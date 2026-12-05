# Memory

A second model (the *memory model*) reads the recent chat every few character replies (every three by default, and
sooner when a scene changes) and writes down what matters: facts, details of the current session, a short summary of
the last few turns, and a history of past scenes. Those notes go back into the prompt, so characters remember what
happened long after it scrolled out of view.

The memory model is chosen once for the whole install (see [Memory model](../setup/memory-model.md)). Without one,
nothing is remembered and the story does not move on its own.

## What the story remembers

Open the **Memory** tab on **This chat → Play**. It lists every memory in four groups: **Facts**, **Session
details**, **Short-term** and **Scene history**. The story sheet's **Memory** page shows a few of them at a glance,
with **Open memory** for the full list.

<a id="pinning"></a>
### Pin, edit or exclude

On each memory:

- **Pin** keeps it in the prompt even when space runs short (📌). If pinned memories do not all fit, the list says
  how many were left out.
- **Edit** fixes the wording. An edited memory is marked "kept by you".
- **Exclude** removes it. A line at the top of the list says so and offers **Undo** until you exclude another one.

"The message it came from changed" means you edited or swiped the message the memory was read from; check it.

Filter by **Character**, and past 50 memories use **Find** to search.

<a id="which-memories"></a>
### Which memories each reply gets

Four switches decide which memories reach a reply. All are on; in Author view they sit under **Settings → Authoring →
Prompt trials**, and none calls a model.

- **Pick memories from the last few messages.** Memories are scored against the last four messages (newer ones count
  more), the character about to speak and who is on stage, not the last line alone. A memory counts as recent when the
  chat last mentioned it, never because it was already in a prompt.
- **Hold back what a character just said.** When a character's reply restates a memory, that memory leaves that
  character's own memory notes for the next six turns, so the same callback is not offered every reply. Your next
  message brings it back at once if it names it. The other characters keep it.
- **Keep the memories the story uses.** A memory a reply used gets stronger; strength fades over turns. When a group is
  full, the weakest memory moves to the archive instead of the oldest being deleted, and the archive brings it back when
  the chat names it ("Recalled from earlier: …"). Pinned, locked and edited memories never move. The archive search
  keeps a small vector index per chat; when you delete the chat, the question that offers to delete its memory lorebook
  offers that index too, and a yes deletes both. Another chat's index is never touched.
- **Recap only what left the prompt.** A session detail, the recent-events summary or a scene summary stays out while
  every message it sums up is still in the prompt word for word (with a four-message margin); once SillyTavern trims
  those messages, it comes back. Pinned and decided memories always stay. The Memory tab shows such a row as held back.

A swipe or edit takes back what the replaced reply counted as said or used.

<a id="what-the-read-writes"></a>
### What the story read may add

Four more switches change what the story read is asked to write. All are on, sit in the same place, and add no model call.
Each tag is optional, so a read that ignores them works as before.

- **Read sees nearby memories.** The read is shown up to 12 stored memories about who and what it is reading, labelled
  m1, m2... A new memory line may say it only repeats one (the stored memory is confirmed, nothing new is stored) or
  changes one (the new line replaces it; the old one stays as history). Kept-out secrets are never shown to the read, and
  locked or decided memories are never replaced.
- **Lookup words on memories.** A memory may carry up to three short lookup words (an object, place or nickname). A reply
  whose last messages use one of them finds the memory, and the archive brings it back.
- **Relations with several partners.** The state notes can hold relations between two named people or things (ally of,
  serves, owes), several at once; an ended relation stays as history and leaves Current state. Two opposite relations
  (ally and enemy, trusts and distrusts) go to the conflict queue for you.
- **Social acts behind feelings.** A feeling change can carry what was done (helped, lied, insulted...). Stories can count
  those acts; an act of yours counts only when your own line shows it.

**Clean memory read contract** (trial, off; Settings → Authoring → Prompt trials, Author view) asks the story read for each
memory one way. The memory type alone decides what is kept for later (fact, relationship, event, preference) and what only
for now (scene, detail); with **Permanent memories with the lasting facts** also on, `expiration=permanent` decides instead.
The FACT line and the revelation and development types leave the prompt. What a character only says (a claim, a report, an
accusation the chat does not show) gets its own claim line, stored as "Ana says: ..." with the session details and never
kept as a lasting fact; a claim told in private carries the listener's tag. A two-line memory reminder sits after the
transcript. Same model calls; off until the memory spike measures it.

## Memorize an existing chat

**Memorize chat** reads the whole chat history into memory, for a chat that started before the extension was on.
It shows progress (`Memorizing: 3/12`) and can be stopped.

## Private knowledge

In a group, each character knows only what they saw or were told. A secret one character keeps is not shown to the
others' replies. A memory that would give such a secret away is left out of the list, or shown without the sentence
that does. You do not need to do anything for this.

SillyTavern's own **Summarize** and **Vector Storage** put the chat summary and recalled past messages into every
character's prompt. Before each character replies, a line there that restates a secret kept from that character is
left out of that character's prompt; the summary, the stored vectors and the chat stay as they are. Switch it off in
**Settings → Models → Knowledge tracking → Keep secrets out of Summarize and Vector Storage**. Other extensions that
copy the chat (VectFox) are not filtered and still show as a problem on **This chat → Play**.

After each story read the extension also notes **who heard what**, in code and without adding to the read: for every
message, the speaker and the group's enabled characters seen on stage, and for a whispered or aside part only the
speaker and the character it names. Nothing uses this record yet; it is measured first. A swipe or edit takes the affected notes back. Switch it off in **This chat → Story settings → Who heard
what** (or for every chat in **Settings → Features**).

## Threads you put off

The story keeps a list of open threads: unresolved conflicts, mysteries, goals still in motion. When you put one off in
your own words ("later", "not now", "let's leave that"), the next story read marks it as **put off**, with your exact
words as the evidence. It is then no longer offered as the current thread, your thread list shows it as "(put off)",
and **What could I do?** can still suggest it as an older thread. It is picked up again as soon as you mention it
yourself; nothing brings it back on a timer. A character saying "later" never counts, and a swipe or edit takes the
change back. The characters still see a put-off thread for now: leaving it out of their prompt is a separate control
(**Leave put-off threads out of the prompt**), off until its replies are rated. Switch the feature off in **This chat →
Story settings → Threads you put off** (or for every chat in **Settings → Features**).

## Old messages leaving the prompt in chunks

Once a long chat no longer fits the reply prompt, SillyTavern drops the oldest message on every reply, so the prompt changes
right after its opening and a local backend reads the whole chat again before each reply. **Drop old messages in chunks to
keep the prompt start** (Settings → Authoring → Prompt trials, off until it is rated) drops them a chunk at a time instead:
about a fifth of the reply context in one step, on fixed points counted from the start of the chat, so the start of the
prompt stays the same until the next chunk and the backend reuses its cache. Each character learns how much history fits
their own prompt from where SillyTavern last had to cut. Only messages the story has already read leave early, and the
memory tiers carry them; quiet and impersonate prompts are left alone. Nothing is stored: a swipe, edit or delete gives the
same cut as replaying the chat, and the saved chat never changes.

## Memory upkeep switches

Six switches under **This chat → Story settings → Prompt memory** (or **Settings → Features**) tune how memory looks after
itself. All are on; each can be switched off on its own to compare.

- **Count real tokens when dropping old messages**: when chunked dropping of old messages is on, each message is measured
  with the model's own tokenizer, so SillyTavern does not trim further messages between two cuts.
- **Keep the recent summary from losing names**: a new rolling summary of recent play is refused, and the previous one
  kept, when it drops a person, place or thing that no other memory still holds, or shrinks below 60% of the old one.
  A summary that dropped names is asked for once more, naming them (one more model call); a name whose line would
  restate a kept secret is never named. After a refusal the next try waits for 12 more messages, and once 36 messages
  have gone unsummarized the next summary is kept even if it drops names or is short (the session journal says so), so
  the recent summary never goes stale. A reply that is not a summary ("I do not recall.") is always refused.
- **Build the story so far from cited memories**: the story so far is written as short statements (8, plus 2 per
  finished chapter, at most 16), each a key event, where things stand, or a lasting fact, and each naming the memories
  it rests on; a statement that names none, or one it was not given, is dropped. Each rewrite starts from the last one,
  so a corrected fact stays corrected. A statement leaves play when a memory it names is corrected, held back as a
  kept secret, or taken back by a swipe, edit or delete; a swipe or delete brings back the statements as they were at
  that point, without a new model call. The Memory tab shows only the key events. Off: one prose summary, as before.
- **Retire what a character knows only on words from the scene**: the knowledge read may end something a character
  knew, believed or kept hidden only by copying the words of the scene that show the change; a retire without them is
  ignored and the row kept, so one weak read cannot end a kept secret. Adding knowledge is unchanged.
- **Settle unclear old-versus-new memories while idle**: when two memories might be an old and a new version of the same
  thing, the memory model gets one short question while nothing is being written; the answer applies at the next reply
  (the old memory is retired, or both are kept). A swipe or edit takes it back.
- **Match places and things to the story's names**: places, groups and things the story names are recorded under the
  story's spelling, so two spellings of one place are one entry.

## Chapters

Some stories end chapters as they go. When one ends, a **Previously** card shows its summary, and the chapter
appears under **Your story** on **This chat → Play**. Older memories are folded into the chapter summary so the prompt
stays small. A wrong summary can be flagged with the flag button on that chapter.

---

[Playing a story](README.md)
