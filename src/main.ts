import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/doto';
import './styles.css';
import { lessonById } from './curriculum/lessons';
import { playDrill, playLesson } from './ui/activities';
import { drillById } from './curriculum/technique';
import { renderTechnique } from './ui/technique';
import { renderEar } from './ui/ear';
import { createApp } from './ui/app';
import { initImports } from './progress/imports';
import { reconnectButton } from './ui/dom';
import { renderHome, renderPath } from './ui/home';
import { renderLibrary, renderPiece } from './ui/library';
import { renderPieceLoop, renderPieceStage, renderPlacement, renderProgress, renderSession, renderSettings } from './ui/screens';

const root = document.getElementById('app') as HTMLElement;
initImports();
const app = createApp();
let cleanup: (() => void) | null = null;

/** Routes of the French-named app, kept working for bookmarks and the home-screen icon. */
const LEGACY: [RegExp, string][] = [
  [/^#\/lecon\//, '#/lesson/'],
  [/^#\/morceau\/([\w-]+)\/boucle$/, '#/piece/$1/loop'],
  [/^#\/morceau\//, '#/piece/'],
  [/^#\/oreille$/, '#/ear'],
  [/^#\/parcours$/, '#/path'],
  [/^#\/bibliotheque$/, '#/library'],
  [/^#\/seance$/, '#/session'],
  [/^#\/progres$/, '#/progress'],
  [/^#\/reglages$/, '#/settings'],
  [/^#\/lexique$/, '#/']
];

function route(): void {
  cleanup?.();
  cleanup = null;
  root.innerHTML = '';
  window.scrollTo(0, 0);
  let hash = location.hash.replace(/\?.*$/, '');
  for (const [re, to] of LEGACY) {
    if (re.test(hash)) {
      hash = hash.replace(re, to);
      history.replaceState(null, '', hash);
      break;
    }
  }
  const home = () => app.go('#/');
  let m: RegExpExecArray | null;
  if ((m = /^#\/lesson\/([\w-]+)$/.exec(hash)) && lessonById(m[1])) {
    cleanup = playLesson(root, app, lessonById(m[1])!, { onExit: home });
  } else if ((m = /^#\/piece\/([\w-]+)\/loop$/.exec(hash))) {
    cleanup = renderPieceLoop(root, app, m[1]);
  } else if ((m = /^#\/piece\/([\w-]+)\/(\d+)$/.exec(hash))) {
    cleanup = renderPieceStage(root, app, m[1], Number(m[2]));
  } else if ((m = /^#\/piece\/([\w-]+)$/.exec(hash))) {
    cleanup = renderPiece(root, app, m[1]);
  } else if ((m = /^#\/technique\/([\w-]+)$/.exec(hash)) && drillById(m[1])) {
    cleanup = playDrill(root, app, drillById(m[1])!, { onExit: () => app.go('#/technique') });
  } else if (hash === '#/ear') {
    cleanup = renderEar(root, app, { onExit: home, again: () => app.refresh() });
  } else if (hash === '#/path') {
    cleanup = renderPath(root, app);
  } else if (hash === '#/technique') {
    cleanup = renderTechnique(root, app);
  } else if (hash === '#/library') {
    cleanup = renderLibrary(root, app);
  } else if (hash === '#/session') {
    cleanup = renderSession(root, app);
  } else if (hash === '#/test') {
    cleanup = renderPlacement(root, app);
  } else if (hash === '#/progress') {
    cleanup = renderProgress(root, app);
  } else if (hash === '#/settings') {
    cleanup = renderSettings(root, app);
  } else {
    if (hash !== '#/' && hash !== '') history.replaceState(null, '', '#/');
    cleanup = renderHome(root, app);
  }
}

window.addEventListener('hashchange', route);
route();
// Every other screen (ear training, warm-up…): the same button, floating bottom-left.
document.body.append(reconnectButton(app, 'floating'));
void app.midi.restore();
