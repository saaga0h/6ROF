// Switching the sound on (Day 16): Safari plays no sound unless the audio
// starts inside a click or key press itself; Chrome lets it start later, once
// the page has had one. The game started the audio at its first sound cue,
// from the game loop, so Safari stayed silent. Spec:
// - the player's unlock(), called in the click or key press that starts
//   flying (and flying on after a pause), makes the audio and resumes it then
//   and there, before any cue;
// - one audio for the whole game: cues after it play on the same one;
// - unlock() again resumes it again if the browser suspended it meanwhile;
// - where there is no audio (making it fails), unlock() and play() go on
//   silently, as before.
import { describe, expect, it, vi } from 'vitest';
import { createPlayer } from '../../src/audio';

function fakeAudio() {
  const ctx = { state: 'suspended', currentTime: 0, resume: vi.fn(() => { ctx.state = 'running'; return Promise.resolve(); }) };
  const make = vi.fn(() => ctx as unknown as AudioContext);
  return { ctx, make };
}

describe('switching the sound on', () => {
  it('unlock() makes the audio and resumes it at once, before any cue', () => {
    const { ctx, make } = fakeAudio();
    const player = createPlayer(make);
    expect(make).not.toHaveBeenCalled(); // nothing until a click or key press
    player.unlock();
    expect(make).toHaveBeenCalledTimes(1);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.state).toBe('running');
  });

  it('one audio for the whole game: cues after it use the same one', () => {
    const { make } = fakeAudio();
    const player = createPlayer(make);
    player.unlock();
    player.play({ kind: 'miss' });
    player.unlock();
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('suspended meanwhile (a pause, another tab): unlock() resumes it again; running, it leaves it be', () => {
    const { ctx, make } = fakeAudio();
    const player = createPlayer(make);
    player.unlock();
    player.unlock();
    expect(ctx.resume, 'already running').toHaveBeenCalledTimes(1);
    ctx.state = 'suspended';
    player.unlock();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
  });

  it('no audio here: unlock() and play() go on silently', () => {
    const player = createPlayer(() => { throw new Error('no Web Audio'); });
    expect(() => player.unlock()).not.toThrow();
    expect(() => player.play({ kind: 'miss' })).not.toThrow();
  });
});
