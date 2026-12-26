import { LOGICAL_HEIGHT, LOGICAL_WIDTH, STAGE_HEIGHT, STAGE_WIDTH, TICK_RATE } from '@/types';

const hudRoot = document.getElementById('hud-root');

if (hudRoot) {
  const card = document.createElement('div');
  card.className = 'boot-card';

  const title = document.createElement('div');
  title.className = 'boot-title';
  title.textContent = '琉璃箱庭：废案回收站';

  const sub = document.createElement('div');
  sub.className = 'boot-sub';
  sub.textContent =
    `Phase 0 核心契约已冻结 · ${STAGE_WIDTH}×${STAGE_HEIGHT} ` +
    `(逻辑 ${LOGICAL_WIDTH}×${LOGICAL_HEIGHT} @ ${TICK_RATE}Hz)`;

  card.append(title, sub);
  hudRoot.replaceChildren(card);
}
