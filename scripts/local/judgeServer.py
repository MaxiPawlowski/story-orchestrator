"""Story Orchestrator local judge server (v2.8 plan 14, A1).

Serves a System One decision model on 127.0.0.1 with TypeSafe's wire:
  GET  /health        -> {"ok", "model", "modelPath", "backend", "device", "loaded", "waiting", "shed"}
  POST /v1/systemone  -> {"model", "answers", "usage"}

Backends:
  decider  in-process `decider-ai` (Mapika/decider), GGUF through its llama.cpp engine.
  proxy    forwards /v1/systemone to another System One server (e.g. jevk5-serve for Plumb-4B)
           and adds /health with the model id and path.
  d1       in-process Liquid d1 (Transformers, the checkpoint's own remote code, offline), `model.system_one`;
           --device cuda|cpu, --dtype bfloat16|float32 (v3.0 92 B2).
  rerank   yes/no questions only: each question's instructions is a document ranked against the state by a
           llama-server started with --reranking (/v1/rerank); the raw score becomes P(yes) through --score-map
           (a monotone map fitted on the tuning split; the raw score as is without one) and is returned beside it in
           `scores` (v3.0 92 B3).

One request runs at a time: a request still queued after --queue-timeout seconds (default 10, the plugin's own
upstream cut) is refused 503 busy, and one whose client left while it queued is dropped before the model runs.

Started by scripts/local/judge.mjs (the tray's Start). Stdlib only, apart from the backend.
"""

import argparse
import json
import math
import os
import select
import socket
import sys
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOOPBACK = {"127.0.0.1", "localhost", "::1"}
MAX_BODY_BYTES = 1_000_000


def finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def clamp01(value):
    return min(1.0, max(0.0, float(value)))


def noul_of(raw):
    if finite(raw):
        return clamp01(raw)
    if not isinstance(raw, dict):
        return None
    for key in ("noul", "probability", "p", "yes"):
        if finite(raw.get(key)):
            return clamp01(raw[key])
    probs = raw.get("probabilities") or raw.get("probs")
    if isinstance(probs, dict):
        for key in ("true", "True", "yes", "Yes"):
            if finite(probs.get(key)):
                return clamp01(probs[key])
    return None


def distribution(raw):
    if not isinstance(raw, dict):
        return None
    probs = raw.get("probabilities") or raw.get("probs")
    if not isinstance(probs, dict):
        return None
    clean = {str(key): float(value) for key, value in probs.items() if finite(value)}
    total = sum(clean.values())
    if not clean or total <= 0:
        return None
    return {key: value / total for key, value in clean.items()}


def choice_answer(raw, question):
    options = list((question.get("criteria") or {}).keys())
    probs = distribution(raw)
    if probs is None:
        return None
    probs = {key: probs.get(key, 0.0) for key in options}
    total = sum(probs.values())
    if total <= 0:
        return None
    probs = {key: value / total for key, value in probs.items()}
    choice = max(options, key=lambda key: probs[key])
    return {"type": "choice", "choice": choice, "confidence": probs[choice], "probabilities": probs}


def score_answer(raw, question):
    levels = list(question.get("criteria") or [])
    probs = distribution(raw)
    if probs is None or not levels:
        return None
    by_index = {}
    for index, level in enumerate(levels):
        value = probs.get(str(index))
        by_index[str(index)] = value if value is not None else probs.get(str(level), 0.0)
    total = sum(by_index.values())
    if total <= 0:
        return None
    by_index = {key: value / total for key, value in by_index.items()}
    score = sum(int(key) * value for key, value in by_index.items())
    top = max(by_index.values())
    return {"type": "score", "score": score, "confidence": top, "probabilities": by_index}


def normalize_answers(raw_answers, questions):
    answers = {}
    if not isinstance(raw_answers, dict):
        return answers
    for key, question in questions.items():
        raw = raw_answers.get(key)
        if raw is None:
            continue
        kind = question.get("type")
        if kind == "noul":
            value = noul_of(raw)
            if value is not None:
                answers[key] = {"type": "noul", "noul": value}
        elif kind == "choice":
            answer = choice_answer(raw, question)
            if answer:
                answers[key] = answer
        elif kind == "score":
            answer = score_answer(raw, question)
            if answer:
                answers[key] = answer
    return answers


def shape_issues(body):
    if not isinstance(body, dict):
        return ["body must be a JSON object"]
    issues = []
    if not isinstance(body.get("state"), dict):
        issues.append("state must be an object")
    questions = body.get("questions")
    if not isinstance(questions, dict) or not questions:
        return issues + ["questions must be a non-empty object"]
    for key, question in questions.items():
        if not isinstance(question, dict) or not str(question.get("instructions", "")).strip():
            issues.append(f"{key}: missing instructions")
        elif question.get("type") not in ("noul", "choice", "score"):
            issues.append(f"{key}: unknown type")
    return issues


def client_gone(sock):
    try:
        readable, _, _ = select.select([sock], [], [], 0)
        if not readable:
            return False
        return sock.recv(1, socket.MSG_PEEK) == b""
    except (OSError, ValueError):
        return True


class DeciderBackend:
    name = "decider"

    def __init__(self, args):
        if args.gpu_layers == 0:
            os.environ["CUDA_VISIBLE_DEVICES"] = ""
        from decider.infer import Decider

        options = {"n_ctx": args.n_ctx, "n_gpu_layers": args.gpu_layers}
        if args.threads:
            options["n_threads"] = args.threads
        folder, file = os.path.split(os.path.abspath(args.model_path))
        self.decider = Decider(folder, gguf_file=file, gguf_options=options)
        self.max_state_tokens = args.max_state_tokens
        self.device = "cpu" if args.gpu_layers == 0 else f"gpu-layers:{args.gpu_layers}"

    def ask(self, state, questions):
        out = self.decider.system_one(state, questions, max_state_tokens=self.max_state_tokens)
        usage = out.get("usage") if isinstance(out, dict) else None
        return (out.get("answers") if isinstance(out, dict) else None), usage


class D1Backend:
    name = "d1"

    def __init__(self, args, model=None):
        self.device = f"{args.device}:{args.dtype}"
        if model is None:
            os.environ["HF_HUB_OFFLINE"] = "1"
            os.environ["TRANSFORMERS_OFFLINE"] = "1"
            if args.device == "cpu":
                os.environ["CUDA_VISIBLE_DEVICES"] = ""
            import torch
            from transformers import AutoModel

            model = AutoModel.from_pretrained(os.path.abspath(args.model_path), trust_remote_code=True, local_files_only=True,
                                              dtype=getattr(torch, args.dtype)).to(args.device)
            model.eval()
        self.model = model

    def ask(self, state, questions):
        out = self.model.system_one(state, questions)
        if not isinstance(out, dict):
            return None, None
        return out.get("answers"), out.get("usage")

    def ask_many(self, requests):
        outs = self.model.system_one_batch([(state, questions) for state, questions in requests])
        return [(out.get("answers"), out.get("usage")) if isinstance(out, dict) else (None, None) for out in outs]


def load_score_map(path):
    if not path:
        return {"id": "raw", "kind": "identity"}
    with open(path, encoding="utf-8") as handle:
        data = json.load(handle)
    issues = score_map_issues(data)
    if issues:
        raise ValueError(f"score map {path}: {'; '.join(issues)}")
    return data


def score_map_issues(data):
    if not isinstance(data, dict) or not str(data.get("id", "")).strip():
        return ["needs an id"]
    if data.get("kind") == "identity":
        return []
    if data.get("kind") != "isotonic":
        return ["kind is isotonic or identity"]
    xs, ys = data.get("x"), data.get("y")
    if not isinstance(xs, list) or not isinstance(ys, list) or len(xs) != len(ys) or not xs:
        return ["x and y are equal-length non-empty lists"]
    if not all(finite(value) for value in xs + ys):
        return ["x and y hold numbers only"]
    if any(later < earlier for earlier, later in zip(xs, xs[1:])) or any(later < earlier for earlier, later in zip(ys, ys[1:])):
        return ["x and y never decrease"]
    if ys[0] < 0 or ys[-1] > 1:
        return ["y lies in [0, 1]"]
    return []


TIE_BREAK = 1e-6


def apply_score_map(score_map, raw):
    if score_map.get("kind") == "identity":
        return clamp01(raw)
    return (1 - TIE_BREAK) * isotonic_value(score_map, raw) + TIE_BREAK * clamp01(raw)


def isotonic_value(score_map, raw):
    xs, ys = score_map["x"], score_map["y"]
    if raw <= xs[0]:
        return clamp01(ys[0])
    if raw >= xs[-1]:
        return clamp01(ys[-1])
    for index in range(1, len(xs)):
        if raw <= xs[index]:
            left, right = xs[index - 1], xs[index]
            if right == left:
                return clamp01(ys[index])
            share = (raw - left) / (right - left)
            return clamp01(ys[index - 1] + share * (ys[index] - ys[index - 1]))
    return clamp01(ys[-1])


def rerank_query(state):
    return state if isinstance(state, str) else json.dumps(state, ensure_ascii=False, indent=1)


def rerank_scores(body, count):
    results = body.get("results") if isinstance(body, dict) else body
    if not isinstance(results, list):
        raise RuntimeError("the reranker answered without results")
    scores = [None] * count
    for row in results:
        if not isinstance(row, dict):
            continue
        index = row.get("index")
        raw = row.get("relevance_score", row.get("score"))
        if isinstance(index, int) and 0 <= index < count and finite(raw):
            scores[index] = float(raw)
    return scores


class RerankBackend:
    name = "rerank"

    def __init__(self, args, post=None):
        self.url = args.upstream.rstrip("/") + "/v1/rerank"
        self.score_map = load_score_map(args.score_map)
        self.device = "upstream"
        self.timeout = getattr(args, "upstream_timeout", 30.0)
        self.post = post or self.post_json

    def ready(self):
        try:
            with urllib.request.urlopen(self.url[: -len("/v1/rerank")] + "/health", timeout=1.5) as response:
                return response.status == 200
        except (OSError, ValueError):
            return False

    def post_json(self, body):
        data = json.dumps(body).encode("utf-8")
        request = urllib.request.Request(self.url, data=data, headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(request, timeout=self.timeout) as response:
            return json.loads(response.read().decode("utf-8"))

    def ask(self, state, questions):
        keys = list(questions.keys())
        wrong = [key for key in keys if questions[key].get("type") != "noul"]
        if wrong:
            raise ValueError(f"the reranker answers yes/no (noul) questions only: {', '.join(wrong)}")
        documents = [str(questions[key].get("instructions", "")) for key in keys]
        scores = rerank_scores(self.post({"query": rerank_query(state), "documents": documents, "top_n": len(documents)}), len(keys))
        answers = {key: {"type": "noul", "noul": apply_score_map(self.score_map, raw)} for key, raw in zip(keys, scores) if raw is not None}
        self.last_scores = {key: raw for key, raw in zip(keys, scores) if raw is not None}
        return answers, {"input_tokens": 0, "output_tokens": 0}


class ProxyBackend:
    name = "proxy"
    device = "upstream"

    def __init__(self, args):
        self.url = args.upstream.rstrip("/") + "/v1/systemone"

    def ask(self, state, questions):
        data = json.dumps({"state": state, "questions": questions}).encode("utf-8")
        request = urllib.request.Request(self.url, data=data, headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(request, timeout=30) as response:
            out = json.loads(response.read().decode("utf-8"))
        return out.get("answers"), out.get("usage")


def make_handler(state):
    class Handler(BaseHTTPRequestHandler):
        server_version = "so-local-judge/1"

        def log_message(self, fmt, *values):
            sys.stderr.write("[local-judge] " + (fmt % values) + "\n")

        def reply(self, status, body):
            data = json.dumps(body).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if self.path.rstrip("/") != "/health":
                return self.reply(404, {"error": "not found"})
            ready = state["backend"] is not None and getattr(state["backend"], "ready", lambda: True)()
            return self.reply(200, {
                "ok": ready,
                "model": state["model_id"],
                "modelPath": state["model_path"],
                "backend": state["backend_name"],
                "device": getattr(state["backend"], "device", None),
                "loaded": state["backend"] is not None,
                "loadSeconds": state["load_seconds"],
                "queueTimeoutSeconds": state["queue_timeout"],
                "waiting": state["waiting"],
                "shed": dict(state["shed"]),
            })

        def do_POST(self):
            if self.path.rstrip("/") != "/v1/systemone":
                return self.reply(404, {"error": "not found"})
            length = int(self.headers.get("Content-Length") or 0)
            if length > MAX_BODY_BYTES:
                return self.reply(413, {"error": "request too large", "tooLarge": True})
            try:
                body = json.loads(self.rfile.read(length).decode("utf-8"))
            except (ValueError, UnicodeDecodeError):
                return self.reply(400, {"error": "request body is not JSON"})
            issues = shape_issues(body)
            if issues:
                return self.reply(400, {"error": "invalid request", "issues": issues})
            started = time.perf_counter()
            with state["counts"]:
                state["waiting"] += 1
            acquired = state["lock"].acquire(timeout=state["queue_timeout"])
            with state["counts"]:
                state["waiting"] -= 1
            if not acquired:
                state["shed"]["busy"] += 1
                return self.reply(503, {"error": "the local judge is busy", "busy": True})
            try:
                if client_gone(self.connection):
                    state["shed"]["gone"] += 1
                    self.close_connection = True
                    return None
                raw, usage = state["backend"].ask(body["state"], body["questions"])
                scores = getattr(state["backend"], "last_scores", None)
            except ValueError as error:
                text = str(error)
                if "token" in text.lower() or "context" in text.lower():
                    return self.reply(413, {"error": "request too large for the local model", "tooLarge": True, "detail": text})
                return self.reply(400, {"error": text})
            except Exception as error:
                return self.reply(500, {"error": f"the local model failed: {error}"})
            finally:
                state["lock"].release()
            answers = normalize_answers(raw, body["questions"])
            usage = usage if isinstance(usage, dict) else {}
            return self.reply(200, {
                "model": state["model_id"],
                "answers": answers,
                **({"scores": scores} if isinstance(scores, dict) else {}),
                "usage": {"input_tokens": int(usage.get("input_tokens") or 0), "output_tokens": int(usage.get("output_tokens") or 0)},
                "latencyMs": round((time.perf_counter() - started) * 1000),
            })

    return Handler


SELF_TEST = [
    ({"a": 0.8}, {"a": {"type": "noul", "instructions": "x"}}, {"a": {"type": "noul", "noul": 0.8}}),
    ({"a": {"noul": 1.4}}, {"a": {"type": "noul", "instructions": "x"}}, {"a": {"type": "noul", "noul": 1.0}}),
    ({"a": {"probabilities": {"true": 0.3, "false": 0.7}}}, {"a": {"type": "noul", "instructions": "x"}}, {"a": {"type": "noul", "noul": 0.3}}),
    ({"a": {"choice": "y", "probabilities": {"x": 1, "y": 3}}}, {"a": {"type": "choice", "instructions": "x", "criteria": {"x": None, "y": None}}},
     {"a": {"type": "choice", "choice": "y", "confidence": 0.75, "probabilities": {"x": 0.25, "y": 0.75}}}),
    ({"a": {"probabilities": {"low": 0.5, "high": 0.5}}}, {"a": {"type": "score", "instructions": "x", "criteria": ["low", "high"]}},
     {"a": {"type": "score", "score": 0.5, "confidence": 0.5, "probabilities": {"0": 0.5, "1": 0.5}}}),
    ({"a": {"probabilities": {"0": 0.2, "1": 0.8}}}, {"a": {"type": "score", "instructions": "x", "criteria": ["low", "high"]}},
     {"a": {"type": "score", "score": 0.8, "confidence": 0.8, "probabilities": {"0": 0.2, "1": 0.8}}}),
    ({"a": "nonsense", "b": 0.1}, {"a": {"type": "noul", "instructions": "x"}}, {}),
]


class FakeD1:
    def __init__(self):
        self.seen = []

    def system_one(self, state, questions):
        self.seen.append((state, questions))
        answers = {}
        for key, question in questions.items():
            if question["type"] == "noul":
                answers[key] = {"type": "noul", "noul": 0.25}
            elif question["type"] == "choice":
                names = list(question["criteria"])
                probs = {name: (0.7 if index == 0 else 0.3 / max(1, len(names) - 1)) for index, name in enumerate(names)}
                answers[key] = {"type": "choice", "choice": names[0], "confidence": 0.7, "probabilities": probs}
            else:
                levels = question["criteria"]
                answers[key] = {"type": "score", "score": 1, "confidence": 0.6, "probabilities": {str(i): (0.6 if i == 1 else 0.4 / (len(levels) - 1)) for i in range(len(levels))},
                                "legend": {str(i): text for i, text in enumerate(levels)}}
        return {"answers": answers, "usage": {"input_tokens": 42, "output_tokens": 0}}

    def system_one_batch(self, requests):
        return [self.system_one(state, questions) for state, questions in requests]


def d1_self_test():
    failures = 0
    fake = FakeD1()
    backend = D1Backend(argparse.Namespace(device="cpu", dtype="float32", model_path=""), model=fake)
    questions = {
        "a": {"type": "noul", "instructions": "x"},
        "b": {"type": "choice", "instructions": "y", "criteria": {"one": "1", "two": "2"}},
        "c": {"type": "score", "instructions": "z", "criteria": ["low", "mid", "high"]},
    }
    raw, usage = backend.ask({"scene": "s"}, questions)
    got = normalize_answers(raw, questions)
    want = {"a": {"type": "noul", "noul": 0.25}, "b": {"type": "choice", "choice": "one", "confidence": 0.7, "probabilities": {"one": 0.7, "two": 0.3}}}
    if {key: got[key] for key in ("a", "b")} != want or got["c"]["type"] != "score" or abs(got["c"]["score"] - 1.0) > 1e-9:
        failures += 1
        print(f"FAIL d1 mapping: {got!r}")
    if usage != {"input_tokens": 42, "output_tokens": 0} or fake.seen != [({"scene": "s"}, questions)]:
        failures += 1
        print(f"FAIL d1 passes state and questions unchanged: {fake.seen!r} {usage!r}")
    many = backend.ask_many([({"s": 1}, {"a": questions["a"]}), ({"s": 2}, {"a": questions["a"]})])
    if [answers["a"]["noul"] for answers, _ in many] != [0.25, 0.25]:
        failures += 1
        print(f"FAIL d1 batch: {many!r}")
    return failures


def rerank_self_test():
    failures = 0
    iso = {"id": "iso-test", "kind": "isotonic", "x": [-2.0, 0.0, 2.0], "y": [0.1, 0.5, 0.9]}
    checks = [(-5, 0.1), (-1, 0.3), (0, 0.5), (1, 0.7), (9, 0.9)]
    for raw, want in checks:
        if abs(isotonic_value(iso, raw) - want) > 1e-9 or abs(apply_score_map(iso, raw) - want) > 2e-6:
            failures += 1
            print(f"FAIL isotonic map at {raw}")
    if apply_score_map(load_score_map(""), 0.42) != 0.42 or apply_score_map(load_score_map(""), 1.7) != 1.0:
        failures += 1
        print("FAIL identity map")
    if score_map_issues({"id": "x", "kind": "isotonic", "x": [1, 0], "y": [0, 1]}) != ["x and y never decrease"] or score_map_issues({"kind": "identity"}) != ["needs an id"]:
        failures += 1
        print("FAIL score_map_issues")
    sent = []

    def post(body):
        sent.append(body)
        return {"results": [{"index": 1, "relevance_score": 2.0}, {"index": 0, "relevance_score": -2.0}]}

    backend = RerankBackend(argparse.Namespace(upstream="http://127.0.0.1:1", score_map=None), post=post)
    backend.score_map = iso
    questions = {"e:0": {"type": "noul", "instructions": "entry zero"}, "e:1": {"type": "noul", "instructions": "entry one"}}
    raw, _ = backend.ask({"scene": "s"}, questions)
    got = normalize_answers(raw, questions)
    if abs(got["e:0"]["noul"] - 0.1) > 2e-6 or abs(got["e:1"]["noul"] - 0.9) > 2e-6 or backend.last_scores != {"e:0": -2.0, "e:1": 2.0}:
        failures += 1
        print(f"FAIL rerank answers: {raw!r} {backend.last_scores!r}")
    if sent[0]["documents"] != ["entry zero", "entry one"] or sent[0]["top_n"] != 2 or '"scene": "s"' not in sent[0]["query"]:
        failures += 1
        print(f"FAIL rerank request: {sent!r}")
    try:
        backend.ask({}, {"a": {"type": "choice", "instructions": "x", "criteria": {"p": None}}})
        failures += 1
        print("FAIL rerank accepted a choice question")
    except ValueError:
        pass
    return failures


def self_test():
    failures = d1_self_test() + rerank_self_test()
    for raw, questions, expected in SELF_TEST:
        got = normalize_answers(raw, questions)
        if json.dumps(got, sort_keys=True) != json.dumps(expected, sort_keys=True):
            failures += 1
            print(f"FAIL {raw!r}: {got!r} != {expected!r}")
    if shape_issues({"state": {}, "questions": {"a": {"type": "wat", "instructions": "x"}}}) != ["a: unknown type"]:
        failures += 1
        print("FAIL shape_issues")
    print("self-test ok" if failures == 0 else f"self-test: {failures} failed")
    return 0 if failures == 0 else 1


def main(argv=None):
    parser = argparse.ArgumentParser(description="Story Orchestrator local judge server")
    parser.add_argument("--backend", choices=["decider", "proxy", "d1", "rerank"], default="decider")
    parser.add_argument("--device", choices=["cuda", "cpu"], default="cuda")
    parser.add_argument("--dtype", choices=["bfloat16", "float16", "float32"], default="bfloat16")
    parser.add_argument("--score-map", default="")
    parser.add_argument("--upstream-timeout", type=float, default=30.0)
    parser.add_argument("--model-path", default="")
    parser.add_argument("--model-id", default="")
    parser.add_argument("--upstream", default="")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8095)
    parser.add_argument("--threads", type=int, default=0)
    parser.add_argument("--gpu-layers", type=int, default=0)
    parser.add_argument("--n-ctx", type=int, default=32768)
    parser.add_argument("--max-state-tokens", type=int, default=28800)
    parser.add_argument("--queue-timeout", type=float, default=10.0)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.host not in LOOPBACK:
        print(f"refusing to listen on {args.host}: the local judge listens on 127.0.0.1 only", file=sys.stderr)
        return 2
    if not args.model_id:
        print("--model-id is required (the served model id a calibration row binds to)", file=sys.stderr)
        return 2
    if args.backend == "decider" and not os.path.isfile(args.model_path):
        print(f"model file not found: {args.model_path} (run: node scripts/local/judge.mjs setup --yes)", file=sys.stderr)
        return 2
    if args.backend == "d1" and not os.path.isfile(os.path.join(args.model_path, "config.json")):
        print(f"d1 checkpoint not found: {args.model_path} (a folder with config.json and the remote code)", file=sys.stderr)
        return 2
    if args.backend in ("proxy", "rerank") and not args.upstream:
        print(f"--upstream is required for the {args.backend} backend", file=sys.stderr)
        return 2
    started = time.perf_counter()
    backends = {"decider": DeciderBackend, "proxy": ProxyBackend, "d1": D1Backend, "rerank": RerankBackend}
    try:
        backend = backends[args.backend](args)
    except ValueError as error:
        print(str(error), file=sys.stderr)
        return 2
    state = {
        "backend": backend,
        "backend_name": backend.name,
        "model_id": f"{args.model_id}+{backend.score_map['id']}" if args.backend == "rerank" else args.model_id,
        "model_path": os.path.abspath(args.model_path) if args.model_path else None,
        "lock": threading.Lock(),
        "counts": threading.Lock(),
        "waiting": 0,
        "load_seconds": round(time.perf_counter() - started, 1),
        "queue_timeout": args.queue_timeout,
        "shed": {"busy": 0, "gone": 0},
    }
    server = ThreadingHTTPServer((args.host, args.port), make_handler(state))
    print(f"[local-judge] {state['model_id']} ({backend.name}, {getattr(backend, 'device', '?')}) on http://{args.host}:{server.server_address[1]}, loaded in {state['load_seconds']} s", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
