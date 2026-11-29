import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planMove, ROUTES } from './so-side-route.mts';

test('planMove moves only the side-pass profiles that are not already on the target', () => {
  const rows = [
    { id: 'a', name: 'Story Orchestrator Memory RunPod', url: ROUTES.gpu0 },
    { id: 'b', name: 'Image Director', url: ROUTES.gpu1 },
    { id: 'c', name: 'Artemis RunPod RP', url: ROUTES.gpu0 },
  ];
  assert.deepEqual(planMove(rows, ROUTES.gpu1), [{ id: 'a', name: 'Story Orchestrator Memory RunPod', from: ROUTES.gpu0, to: ROUTES.gpu1 }]);
  assert.deepEqual(planMove(rows, ROUTES.gpu0).map((move) => move.id), ['b']);
});
