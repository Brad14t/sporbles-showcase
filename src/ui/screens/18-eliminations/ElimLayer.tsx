// 18 Eliminations on the board: each playing elimination's keyframes and layer (engine.ts), in board units.
import { Fragment } from 'react';
import './eliminations.css';

export interface ElimDraw {
  key: string;
  css: string;
  html: string;
}

export function ElimLayer({ items }: { items: readonly ElimDraw[] }) {
  return (
    <>
      {items.map((e) => (
        <Fragment key={e.key}>
          <style>{e.css}</style>
          <div className="el-layer" aria-hidden="true" dangerouslySetInnerHTML={{ __html: e.html }} />
        </Fragment>
      ))}
    </>
  );
}
