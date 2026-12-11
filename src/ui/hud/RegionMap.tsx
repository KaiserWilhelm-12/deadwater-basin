import { useEffect, useRef } from 'react';
import type { MapInfo } from '../../game';
import { Icon } from '../Icon';
import { touchOnly } from './Actions';
import './panels.css';

/** Zoomable, pannable regional map: terrain image, labels, the player, and only the chunks already visited are bright. */
export function RegionMap({ info, onClose }: { info: MapInfo; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useRef({ zoom: 0.15, cx: 0, cy: 0, init: false });
  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext('2d')!;
    const v = view.current;
    if (!v.init) { const p = info.player(); v.cx = p.x; v.cy = p.y; v.init = true; }
    let raf = 0, drag: { x: number; y: number } | null = null, pinch = 0;
    const pts = new Map<number, { x: number; y: number }>();
    const draw = () => {
      const W = (cv.width = cv.clientWidth), H = (cv.height = cv.clientHeight);
      ctx.fillStyle = '#0b0d0a'; ctx.fillRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;
      const z = v.zoom, ox = W / 2 - v.cx * z, oy = H / 2 - v.cy * z;
      ctx.drawImage(info.img, ox, oy, info.size * z, info.size * z);
      const cpr = info.size / 32, seen = info.seen();
      ctx.fillStyle = 'rgba(8,12,10,0.72)';
      for (let cy = 0; cy < cpr; cy++) for (let cx = 0; cx < cpr; cx++) if (!seen[cy * cpr + cx]) ctx.fillRect(ox + cx * 32 * z, oy + cy * 32 * z, 32 * z + 0.5, 32 * z + 0.5);
      ctx.strokeStyle = 'rgba(230,240,235,0.16)'; ctx.fillStyle = 'rgba(230,240,235,0.5)'; ctx.font = '10px monospace'; ctx.textAlign = 'left';
      for (let k = 0; k <= info.size / 256; k++) { // 250 m sector grid, columns A.. and rows 1..
        ctx.beginPath(); ctx.moveTo(ox + k * 256 * z, oy); ctx.lineTo(ox + k * 256 * z, oy + info.size * z); ctx.moveTo(ox, oy + k * 256 * z); ctx.lineTo(ox + info.size * z, oy + k * 256 * z); ctx.stroke();
        if (k < info.size / 256) { ctx.fillText(String.fromCharCode(65 + k), ox + k * 256 * z + 3, Math.max(12, oy + 11)); ctx.fillText(String(k + 1), Math.max(3, ox + 3), oy + k * 256 * z + 12); }
      }
      ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center';
      for (const p of info.places) {
        if (p.kind !== 'town' && z < 0.4) continue;
        const x = ox + p.x * z, y = oy + p.y * z;
        ctx.fillStyle = p.kind === 'town' ? '#f2e6b8' : p.kind === 'water' ? '#8fc3e6' : '#cfd8d3';
        ctx.fillText(p.name, x, y); }
      ctx.fillStyle = '#d8b64c';
      const pl = info.player(), px = ox + pl.x * z, py = oy + pl.y * z;
      ctx.beginPath(); ctx.arc(px, py, 5, 0, 7); ctx.fill();
      ctx.strokeStyle = '#d8b64c'; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + pl.fx * 14, py + pl.fy * 14); ctx.stroke();
      ctx.fillStyle = '#9ad'; for (const c of info.cars()) { const cxp = Math.floor(c.x / 32), cyp = Math.floor(c.y / 32); if (seen[cyp * cpr + cxp]) ctx.fillRect(ox + c.x * z - 2, oy + c.y * z - 2, 4, 4); }
      raf = requestAnimationFrame(draw);
    };
    draw();
    const down = (e: PointerEvent) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); drag = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size >= 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) v.zoom = Math.min(3, Math.max(0.12, v.zoom * (d / pinch))); pinch = d; drag = null; }
      else if (drag) { v.cx -= (e.clientX - drag.x) / v.zoom; v.cy -= (e.clientY - drag.y) / v.zoom; drag = { x: e.clientX, y: e.clientY }; }
    };
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; drag = pts.size === 1 ? { ...[...pts.values()][0] } : null; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); v.zoom = Math.min(3, Math.max(0.12, v.zoom * Math.exp(-e.deltaY * 0.002))); };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('wheel', wheel, { passive: false });
    return () => { cancelAnimationFrame(raf); cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); cv.removeEventListener('wheel', wheel); };
  }, [info]);
  return (
    <div className="hp-map" role="dialog" aria-label="Region map">
      <canvas ref={ref} />
      <div className="dw-glass hp-maphead">
        <Icon id="act/map" size={16} /><b>Region map</b>
        <span className="hint">Drag to pan · pinch or wheel to zoom · dim areas are unexplored</span>
        <span className="hp-legend"><i className="you" />You <i className="car" />Car</span>
        <button className="dw-btn small" onPointerDown={onClose}>Close{!touchOnly && <span className="dw-kbd">N</span>}</button>
      </div>
      <div className="hp-attrib">{info.attribution}</div>
    </div>
  );
}
