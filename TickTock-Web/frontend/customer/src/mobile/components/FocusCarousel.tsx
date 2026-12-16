import { useEffect, useRef, useState } from 'react';
import { DialIcon } from './DialIcon';
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from 'motion/react';
import { tr } from '../language';

const faces = ['圆环', '极简', '点阵'];
const circumference = 2 * Math.PI * 86;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const two = (n: number) => String(n).padStart(2, '0');

function formatTime(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  return (hours ? hours + ':' : '') + two(Math.floor(seconds / 60) % 60) + ':' + two(seconds % 60);
}

type DialProps = {
  seconds: number;
  duration: number;
  status: 'idle' | 'paused' | 'running';
  onEdit: (anchor: DOMRect) => void;
};

function Dial({ index, position, active, seconds, status, duration, onEdit }: DialProps & {
  key?: string;
  index: number;
  position: MotionValue<number>;
  active: boolean;
}) {
  const range = [index - 1, index, index + 1];
  const scale = useTransform(position, range, [0.85, 1, 0.85]);
  const rotateY = useTransform(position, range, [22, 0, -22]);
  const opacity = useTransform(position, range, [0.62, 1, 0.62]);
  const progress = 1 - seconds / duration;
  const idle = status === 'idle';
  const label = idle ? tr('准备开始') : status === 'running' ? tr('专注中...') : tr('已暂停');
  const text = formatTime(seconds);
  return (
    <motion.div className="dial-page" aria-hidden={!active} inert={!active}
      style={{ transformPerspective: 800, rotateY, scale, opacity }}>
      <div className="dial-card" data-face={index}>
        {index === 0 && (
          <svg aria-hidden="true" width="180" height="180" viewBox="0 0 180 180">
            <circle cx="90" cy="90" r="86" fill="none" stroke="var(--dial-track)" strokeWidth="8" />
            <circle cx="90" cy="90" r="86" fill="none" stroke="#EA580C" strokeWidth="8"
              strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - progress)} />
          </svg>
        )}
        {index === 2 && (
          <div className="dial-dots" aria-hidden="true">
            {Array.from({ length: 60 }, (_, i) => <i key={i} data-filled={i < Math.round(progress * 60)} />)}
          </div>
        )}
        <button type="button" className="dial-time" disabled={!idle} aria-label={idle ? tr('设置专注时长') : undefined}
          onClick={e => onEdit(e.currentTarget.getBoundingClientRect())}>
          <b data-long={text.length > 5}>{text}</b>
          {index === 0 && idle && <DialIcon name="create-outline" size={16} />}
          {index === 1 && <>
            <span className="dial-progress"><i style={{ width: (100 * progress) + '%' }} /></span>
            <span className="dial-label">{label}</span>
          </>}
        </button>
        {index === 0 && <span className="dial-label">{label}</span>}
      </div>
    </motion.div>
  );
}

export function FocusCarousel({ identity, ...dial }: DialProps & { key?: string; identity: string }) {
  const key = 'focus-face/' + identity;
  const [selected, setSelected] = useState(() => Math.max(0, faces.indexOf(localStorage.getItem(key) ?? '')));
  const position = useMotionValue(selected);
  const trackX = useTransform(position, value => -value * 100 + '%');
  const dotX = useTransform(position, value => value * 24);
  const reduced = useReducedMotion();
  const drag = useRef<{
    pointer: number; x: number; y: number; previousX: number; time: number; speed: number; start: number;
  } | null>(null);
  useEffect(() => () => position.stop(), [position]);
  function settle(index: number) {
    drag.current = null;
    setSelected(index);
    localStorage.setItem(key, faces[index]);
    if (reduced) position.jump(index);
    else animate(position, index, { type: 'spring', damping: 24, stiffness: 230, velocity: 0 });
  }

  return (
    <section className="dial-carousel">
      <div className="dial-window" data-horizontal
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          drag.current = {
            pointer: event.pointerId, x: event.clientX, y: event.clientY, previousX: event.clientX,
            time: event.timeStamp, speed: 0, start: position.get(),
          };
        }}
        onPointerMove={event => {
          const gesture = drag.current;
          if (!gesture || event.pointerId !== gesture.pointer) return;
          const view = event.currentTarget;
          const dx = event.clientX - gesture.x;
          if (!view.hasPointerCapture(gesture.pointer)) {
            if (Math.abs(event.clientY - gesture.y) > 10) {
              drag.current = null;
              return;
            }
            if (Math.abs(dx) < 5) return;
            view.setPointerCapture(gesture.pointer);
            position.stop();
          }
          const elapsed = event.timeStamp - gesture.time;
          if (elapsed > 0) gesture.speed = (event.clientX - gesture.previousX) / elapsed;
          gesture.previousX = event.clientX;
          gesture.time = event.timeStamp;
          position.set(clamp(gesture.start - dx / view.clientWidth, 0, faces.length - 1));
        }}
        onPointerUp={event => {
          const gesture = drag.current;
          if (!gesture || event.pointerId !== gesture.pointer) return;
          drag.current = null;
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const width = event.currentTarget.clientWidth;
          const travel = (gesture.x - event.clientX) / width;
          const momentum = event.timeStamp - gesture.time < 100 ? clamp(-gesture.speed * 130 / width, -0.35, 0.35) : 0;
          const projected = gesture.start + travel + (travel * momentum > 0 ? momentum : 0);
          const origin = Math.round(gesture.start);
          settle(clamp(Math.round(projected), Math.max(0, origin - 1), Math.min(faces.length - 1, origin + 1)));
        }}
        onPointerCancel={() => { if (drag.current) settle(selected); }}>
        <motion.div className="dial-track" style={{ x: trackX }}>
          {faces.map((face, index) => <Dial key={face} index={index} position={position} active={index === selected} {...dial} />)}
        </motion.div>
      </div>
      <div className="dial-navigation">
        {faces.map((face, index) => (
          <button type="button" key={face} aria-label={tr(face)} aria-pressed={selected === index}
            onClick={() => settle(index)}><i /></button>
        ))}
        <motion.i style={{ x: dotX }} />
      </div>
    </section>
  );
}
