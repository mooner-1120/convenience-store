// 저장 기능: 브라우저 localStorage (실패해도 게임은 계속된다)
const KEY = 'convenience-store-save-v2';

export function saveGame(save) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...save, savedAt: Date.now() })); return true; } catch { return false; }
}
export function loadGame() {
  try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
export function clearSave() {
  try { localStorage.removeItem(KEY); } catch { /* 무시 */ }
}
