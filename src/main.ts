import { Game } from './Game';

const container = document.getElementById('app');
if (!container) {
  throw new Error('找不到 #app 容器');
}
new Game(container);
