/* Videos de los ejercicios (desde 4.24.0). Enlaces a la biblioteca de Catalyst Athletics (catalystathletics.com/exercises), revisados por
   Felipe el 2-dic-2026 (tabla «Equivalencias ejercicios WL – Catalyst»). Solo se enlaza: el contenido es de Catalyst y se abre fuera de la app.
   Clave: id del ejercicio en la app (de fábrica o exId del catálogo del plan). Valor: [número de Catalyst, nombre en la dirección, 1 si la técnica
   es aproximada (no es la variante exacta que se hace en el entrenamiento)]. Cada ejercicio puede tener su propio enlace en «video»
   (cualquier https); «video» vacío ('') quita el video. Sin lógica de pantalla. */
export const VIDEOS = {
  'snatch': [58, "Snatch"],
  'parallel-thigh-snatch-balance': [80, "Snatch-Balance", 1],
  'deficit-snatch': [387, "Snatch-On-Riser"],
  'hip-snatch': [394, "Hip-Snatch"],
  'power-snatch': [61, "Power-Snatch"],
  'hip-power-snatch': [466, "Muscle-Snatch-From-Power-Position"],
  'hang-power-snatch': [62, "Hang-Power-Snatch"],
  'snatch-balance': [80, "Snatch-Balance"],
  'heaving-snatch-balance': [82, "Heaving-Snatch-Balance"],
  'overhead-squat': [79, "Overhead-Squat"],
  'drop-snatch': [312, "Drop-Snatch"],
  'tall-snatch': [217, "Tall-Snatch"],
  'hang-snatch': [63, "Hang-Snatch"],
  'below-knee-hang-snatch': [63, "Hang-Snatch", 1],
  'hang-high-pull': [99, "Snatch-High-Pull", 1],
  'snatch-grip-press': [386, "Snatch-Press"],
  'snatch-grip-push-press': [89, "Snatch-Push-Press"],
  'standing-snatch-grip-push-press': [89, "Snatch-Push-Press"],
  'snatch-speed-pull': [385, "Snatch-Speed-Pull"],
  'snatch-pull': [97, "Snatch-Pull"],
  'snatch-deadlift': [187, "Snatch-Deadlift"],
  'snatch-with-2-s-pause-below-knee-and-1-s-pause-above-knee-sn': [392, "Segment-Snatch", 1],
  'snatch-with-above-knee-pause-snatch-pull': [392, "Segment-Snatch", 1],
  'clean': [59, "Clean"],
  'hang-clean': [68, "Hang-Clean"],
  'below-knee-hang-clean': [68, "Hang-Clean", 1],
  'hang-muscle-clean': [664, "Hang-Muscle-Clean"],
  'clean-from-power-position': [433, "Clean-From-Power-Position"],
  'floating-clean': [644, "Floating-Clean"],
  'no-jump-clean': [378, "Clean-With-No-Jump"],
  'deficit-clean': [374, "Clean-On-Riser"],
  'three-position-clean': [70, "3-Position-Clean"],
  'two-position-clean': [1, "2-Position-Clean"],
  'clean-deadlift': [176, "Clean-Deadlift"],
  'clean-long-pull': [321, "Clean-Long-Pull"],
  'clean-pull-with-pause-below-knee': [322, "Clean-Segment-Pull", 1],
  'below-knee-hang-high-pull': [100, "Clean-High-Pull", 1],
  'hang-clean-pull': [361, "Hang-Clean-Pull"],
  'clean-speed-pull': [373, "Clean-Speed-Pull"],
  'clean-pull': [98, "Clean-Pull"],
  'split-jerk': [60, "Split-Jerk"],
  'push-press': [87, "Push-Press"],
  'push-jerk': [405, "Push-Jerk"],
  'power-jerk': [72, "Power-Jerk"],
  'paused-push-press': [639, "Pause-Push-Press"],
  'jerk-drive-and-immediate-rack-re-catch': [413, "Jerk-Drive"],
  'short-explosive-jerk-drive-and-re-catch': [413, "Jerk-Drive", 1],
  'behind-the-neck-split-jerk': [213, "Split-Jerk-Behind-The-Neck"],
  'behind-the-neck-jerk': [213, "Split-Jerk-Behind-The-Neck", 1],
  'drop-to-split': [417, "Drop-To-Split"],
  'jerk-balance': [193, "Jerk-Balance"],
  'jerk-split-slide-drill': [411, "Jump-To-Split", 1],
  'clean-and-jerk': [76, "Clean-Jerk"],
  'squat': [77, "Back-Squat"],
  'back-squat': [77, "Back-Squat"],
  'front-squat': [78, "Front-Squat"],
  'one-and-a-half-rep-front-squat': [605, "1-14-Front-Squat"],
  'romanian-deadlift': [101, "Romanian-Deadlift-RDL"],
  'strict-military-press': [90, "Press"],
  'pull-up': [39, "Pull-up"],
  'barbell-bent-over-row': [171, "Bent-Row"],
  'leg-extension': [570, "Leg-Extension"],
  'leg-curl': [559, "Hamstring-Curl"],
  'back-extension': [425, "Back-Extension-Hyperextension"],
  'roman-chair-back-extension': [425, "Back-Extension-Hyperextension"],
  'standing-barbell-triceps-extension': [804, "Barbell-Overhead-Tricep-Extension"],
  'dumbbell-fly': [825, "Dumbbell-Lateral-Raise"],
  'barbell-biceps-curl': [838, "EZ-Curl"],
  'ez-bar-biceps-curl': [838, "EZ-Curl"],
  'lu-xiaojun-raises': [865, "Overhead-Lateral-Raise"],
  '30-second-plank': [448, "Plank"],
  '30-second-weighted-plank': [448, "Plank"],
  'leg-extension-leg-curl': [570, "Leg-Extension"],
  'cj': [76, "Clean-Jerk"],
  'psnatch': [61, "Power-Snatch"],
  'pclean': [67, "Power-Clean"],
  'jerk': [60, "Split-Jerk"],
  'ohsq': [79, "Overhead-Squat"],
  'snpull': [97, "Snatch-Pull"],
  'clpull': [98, "Clean-Pull"],
  'bsq': [77, "Back-Squat"],
  'fsq': [78, "Front-Squat"],
  'pp': [87, "Push-Press"],
  'press': [90, "Press"],
  'rdl': [101, "Romanian-Deadlift-RDL"],
  'row': [171, "Bent-Row"]
};
const CATALYST = 'https://www.catalystathletics.com/exercise/';
/* Enlace precargado de un id, o null. */
export function defaultVideo(id) {
  const v = Object.prototype.hasOwnProperty.call(VIDEOS, id) ? VIDEOS[id] : null;
  return v ? { url: CATALYST + v[0] + '/' + v[1] + '/', approx: !!v[2] } : null;
}
/* Enlace válido: https, sin espacios, hasta 300 caracteres. Devuelve '' si no sirve. */
export function cleanVideoUrl(v) {
  const t = String(v == null ? '' : v).trim();
  return /^https:\/\/[^\s<>"']{3,292}$/i.test(t) ? t : '';
}
/* Video de un ejercicio: el propio (e.video) o el precargado. { url, approx } o null. */
export function videoOf(e) {
  if (!e) return null;
  if (typeof e.video === 'string') { const u = cleanVideoUrl(e.video); return u ? { url: u, approx: false } : null; }
  return defaultVideo(e.id || e.exId);
}
