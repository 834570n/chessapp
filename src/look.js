// Your own choice of board colours, pieces and move sounds (unlocks.js), on this device.
const KEY = 'look';
// {board, pieces, sound}: ids of unlocks, or missing for the theme's own.
export function look() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
export function saveLook(kind, id) { try { localStorage.setItem(KEY, JSON.stringify({ ...look(), [kind]: id || undefined })); } catch (e) { /* it lasts until the app closes */ } }
