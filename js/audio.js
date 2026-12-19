/* Tone.js 音訊：生成式背景音樂、環境底噪與互動音效 */
let ready = false, on = false, T = null;
let pad, pluck, bell, horn, boat, noise, noiseFilter, noiseGain, metal, kick, master, loop;
const SCALE = ['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5'];
const CHORDS = [['C3', 'G3', 'E4'], ['A2', 'E3', 'C4'], ['F2', 'C3', 'A3'], ['G2', 'D3', 'B3']];

async function init() {
  T = window.Tone;
  if (!T) throw new Error('Tone.js 未載入');
  await T.start();
  master = new T.Volume(-8).toDestination();
  const rev = new T.Reverb({ decay: 5, wet: 0.35 }).connect(master);
  pad = new T.PolySynth(T.Synth, { oscillator: { type: 'triangle' }, envelope: { attack: 1.5, release: 3 }, volume: -20 }).connect(rev);
  pluck = new T.PluckSynth({ volume: -8 }).connect(rev);
  bell = new T.MetalSynth({ envelope: { decay: 1.4, release: 0.6 }, harmonicity: 3.1, resonance: 1800, volume: -22 }).connect(rev);
  horn = new T.PolySynth(T.Synth, { oscillator: { type: 'square' }, envelope: { attack: 0.05, release: 0.3 }, volume: -18 }).connect(rev);
  boat = new T.Synth({ oscillator: { type: 'sawtooth' }, envelope: { attack: 0.2, release: 0.8 }, volume: -16 }).connect(rev);
  metal = new T.MembraneSynth({ volume: -10 }).connect(rev);
  kick = new T.NoiseSynth({ noise: { type: 'brown' }, envelope: { attack: 0.005, decay: 0.6 }, volume: -8 }).connect(rev);
  noiseFilter = new T.AutoFilter({ frequency: 0.08, baseFrequency: 300, octaves: 2.5 }).start();
  noiseGain = new T.Gain(0.12).connect(master);
  noise = new T.Noise('pink').connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  let step = 0;
  loop = new T.Loop((time) => {
    const ch = CHORDS[Math.floor(step / 8) % CHORDS.length];
    if (step % 8 === 0) pad.triggerAttackRelease(ch, '1m', time);
    if (Math.random() < 0.55) pluck.triggerAttackRelease(SCALE[Math.floor(Math.random() * SCALE.length)], '8n', time);
    step++;
  }, '4n');
  T.Transport.bpm.value = 76;
  ready = true;
}

export const audio = {
  get on() { return on; },
  async toggle() {
    if (!ready) await init();
    on = !on;
    if (on) { noise.start(); T.Transport.start(); loop.start(0); master.volume.rampTo(-8, 0.5); }
    else { master.volume.rampTo(-60, 0.4); setTimeout(() => { if (!on) { T.Transport.pause(); noise.stop(); } }, 450); }
    return on;
  },
  /** 依環境改變底噪：海浪、河流、山風、街道 */
  setEnv(env) {
    if (!ready) return;
    const f = { sea: [220, 0.18, 0.12], river: [700, 0.1, 0.3], mountain: [500, 0.07, 0.05], lake: [400, 0.06, 0.1], plain: [600, 0.05, 0.08], island: [260, 0.1, 0.08] }[env] || [400, 0.06, 0.1];
    noiseFilter.baseFrequency = f[0]; noiseGain.gain.rampTo(f[1], 1); noiseFilter.frequency.value = f[2];
  },
  sfx(name) {
    if (!ready || !on) return;
    const now = T.now();
    try {
      switch (name) {
        case 'horn': horn.triggerAttackRelease(['E4', 'G#4'], 0.5, now); horn.triggerAttackRelease(['E4', 'G#4'], 0.9, now + 0.6); break;
        case 'boathorn': boat.triggerAttackRelease('A1', 1.4, now); break;
        case 'ding': for (let i = 0; i < 6; i++) bell.triggerAttackRelease('C6', 0.1, now + i * 0.35); break;
        case 'bell': bell.triggerAttackRelease('G2', 2, now); break;
        case 'boom': kick.triggerAttackRelease(0.6, now); metal.triggerAttackRelease('C1', 0.5, now); break;
        case 'clank': metal.triggerAttackRelease('G2', 0.2, now); metal.triggerAttackRelease('D2', 0.2, now + 0.25); break;
        case 'meow': boat.triggerAttackRelease('E5', 0.25, now); break;
        case 'fire': case 'whoosh': case 'water': kick.triggerAttackRelease(0.4, now); break;
        case 'engine': for (let i = 0; i < 6; i++) metal.triggerAttackRelease('A1', 0.08, now + i * 0.12); break;
        case 'saw': horn.triggerAttackRelease(['A5'], 0.6, now); break;
        case 'fly': kick.triggerAttackRelease(1.2, now); pluck.triggerAttackRelease('G5', '8n', now + 0.2); break;
        case 'lantern': pluck.triggerAttackRelease('C5', '8n', now); pluck.triggerAttackRelease('G5', '8n', now + 0.15); pluck.triggerAttackRelease('C6', '8n', now + 0.3); break;
        default: pluck.triggerAttackRelease(SCALE[Math.floor(Math.random() * SCALE.length)], '16n', now);
      }
    } catch (e) { /* 音效重疊時忽略 */ }
  },
};
