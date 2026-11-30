// Browser-only asset map: Vite turns each ?url import into a hashed dist
// URL served under /assets. Imported by main.js, never by Node tests.
import ambient from './audio/ambient-cave.ogg?url';
import chase from './audio/chase.mp3?url';
import fire from './audio/fire-crackle.wav?url';
import click from './audio/ui-click.ogg?url';
import confirm from './audio/ui-confirm.ogg?url';
import pickup from './audio/gem-pickup.ogg?url';
import drop from './audio/gem-drop.ogg?url';
import bank from './audio/treasure-bank.ogg?url';
import caught from './audio/caught.ogg?url';
import roundstart from './audio/round-start.ogg?url';
import begin from './audio/begin-chase.ogg?url';
import monsterplace from './audio/monster-place.ogg?url';
import trapplace from './audio/trap-place.ogg?url';
import hit from './audio/skeleton-hit.ogg?url';
import flail from './audio/flail.ogg?url';
import step0 from './audio/step-00.ogg?url';
import step1 from './audio/step-01.ogg?url';
import step2 from './audio/step-02.ogg?url';
import step3 from './audio/step-03.ogg?url';
import step4 from './audio/step-04.ogg?url';
import step5 from './audio/step-05.ogg?url';
import step6 from './audio/step-06.ogg?url';
import step7 from './audio/step-07.ogg?url';
import step8 from './audio/step-08.ogg?url';
import step9 from './audio/step-09.ogg?url';
import growl1 from './audio/growl-1.ogg?url';
import growl2 from './audio/growl-2.ogg?url';
import growl3 from './audio/growl-3.ogg?url';

export const AUDIO_SAMPLES = {
  ambient, chase, fire, click, confirm, pickup, drop, bank, caught,
  roundstart, begin, monsterplace, trapplace, hit, flail,
};
export const AUDIO_STEPS = [step0, step1, step2, step3, step4, step5, step6, step7, step8, step9];
export const AUDIO_GROWLS = [growl1, growl2, growl3];
