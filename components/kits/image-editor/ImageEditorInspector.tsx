'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { IMAGE_EDITOR_FILTERS, type ImageLayer, type ImageScene } from '@/lib/kits/image-editor'
import styles from './editor.module.css'

function Numeric({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
}) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <input
        type="number"
        value={Math.round(value * 100) / 100}
        min={min}
        max={max}
        step={step}
        onChange={(event) => {
          if (event.target.value !== '' && Number.isFinite(Number(event.target.value)))
            onChange(
              Math.max(min ?? -Infinity, Math.min(max ?? Infinity, Number(event.target.value))),
            )
        }}
      />
    </label>
  )
}
function Color({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <span className={styles.colorControl}>
        <input
          type="color"
          value={/^#[a-f\d]{6}$/i.test(value) ? value : '#ff6b00'}
          onChange={(event) => onChange(event.target.value)}
        />
        <span>{value === 'transparent' ? 'None' : value.toUpperCase()}</span>
      </span>
    </label>
  )
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className={styles.inspectorSection} open>
      <summary>{title}</summary>
      <div className={styles.sectionBody}>{children}</div>
    </details>
  )
}

export function ImageEditorInspector({
  scene,
  selectedId,
  screenshot,
  onSceneChange,
  onResize,
  onLayerChange,
  onSelect,
  onDuplicate,
  onDelete,
  onOrder,
  onRotateScene,
  onFlipScene,
}: {
  scene: ImageScene
  selectedId: string | null
  screenshot: boolean
  onSceneChange: (patch: Partial<ImageScene>) => void
  onResize: (width: number, height: number, scaleLayers: boolean) => void
  onLayerChange: (id: string, patch: Partial<ImageLayer>) => void
  onSelect: (id: string) => void
  onDuplicate: () => void
  onDelete: () => void
  onOrder: (delta: number) => void
  onRotateScene: (clockwise: boolean) => void
  onFlipScene: (axis: 'horizontal' | 'vertical') => void
}) {
  const selected = scene.layers.find((layer) => layer.id === selectedId)
  const index = scene.layers.findIndex((layer) => layer.id === selectedId)
  const [width, setWidth] = useState(scene.width),
    [height, setHeight] = useState(scene.height)
  const [scaleLayers, setScaleLayers] = useState(true)
  useEffect(() => {
    setWidth(scene.width)
    setHeight(scene.height)
  }, [scene.width, scene.height])
  const update = (patch: Partial<ImageLayer>) => {
    if (selected) onLayerChange(selected.id, patch)
  }
  return (
    <aside className={styles.inspector} aria-label="Image editor inspector">
      <Section title="Layers">
        <p className={styles.hint}>Top layers appear in front. Select an object to edit it.</p>
        <ul className={styles.layerList} aria-label="Image layers">
          {[...scene.layers].reverse().map((layer) => (
            <li
              key={layer.id}
              className={layer.id === selectedId ? styles.selectedLayer : undefined}
            >
              <button
                type="button"
                aria-label={`Select ${layer.name} layer`}
                onClick={() => onSelect(layer.id)}
                className={styles.layerName}
              >
                <FacetedGlyph
                  kind={
                    layer.kind === 'image' ? 'image-plus' : layer.kind === 'text' ? 'edit' : 'grid'
                  }
                  size={14}
                />
                <span>{layer.name}</span>
              </button>
              <button
                type="button"
                aria-label={`${layer.visible ? 'Hide' : 'Show'} ${layer.name}`}
                aria-pressed={!layer.visible}
                onClick={() => onLayerChange(layer.id, { visible: !layer.visible })}
                className={styles.smallButton}
              >
                {layer.visible ? '◉' : '○'}
              </button>
              <button
                type="button"
                aria-label={`${layer.locked ? 'Unlock' : 'Lock'} ${layer.name}`}
                aria-pressed={layer.locked}
                onClick={() => onLayerChange(layer.id, { locked: !layer.locked })}
                className={styles.smallButton}
              >
                <FacetedGlyph kind="lock" size={12} />
              </button>
            </li>
          ))}
        </ul>
        {!scene.layers.length && (
          <p className={styles.hint}>Add an image, text or a shape to begin.</p>
        )}
        <div className={styles.actionGrid}>
          <button
            type="button"
            disabled={!selected || index >= scene.layers.length - 1}
            onClick={() => onOrder(1)}
          >
            Bring forward ↑
          </button>
          <button type="button" disabled={!selected || index <= 0} onClick={() => onOrder(-1)}>
            Send backward ↓
          </button>
          <button type="button" disabled={!selected} onClick={onDuplicate}>
            Duplicate layer
          </button>
          <button type="button" disabled={!selected || selected.locked} onClick={onDelete}>
            Delete layer
          </button>
        </div>
      </Section>
      {selected && (
        <Section title="Selected layer">
          <label className={styles.field}>
            <span>Layer name</span>
            <input
              value={selected.name}
              maxLength={80}
              onChange={(event) => update({ name: event.target.value })}
            />
          </label>
          <fieldset disabled={selected.locked} className={styles.fieldset}>
            <div className={styles.fieldGrid}>
              <Numeric label="Layer X" value={selected.x} onChange={(x) => update({ x })} />
              <Numeric label="Layer Y" value={selected.y} onChange={(y) => update({ y })} />
              <Numeric
                label="Layer width"
                value={selected.width}
                min={1}
                max={16384}
                onChange={(width) => update({ width })}
              />
              <Numeric
                label="Layer height"
                value={selected.height}
                min={1}
                max={16384}
                onChange={(height) => update({ height })}
              />
              <Numeric
                label="Rotation"
                value={selected.rotation}
                min={-360}
                max={360}
                onChange={(rotation) => update({ rotation })}
              />
              <Numeric
                label="Opacity (%)"
                value={selected.opacity * 100}
                min={0}
                max={100}
                onChange={(opacity) => update({ opacity: opacity / 100 })}
              />
            </div>
            {selected.kind === 'text' && (
              <>
                <label className={styles.field}>
                  <span>Text content</span>
                  <textarea
                    value={selected.text}
                    rows={3}
                    maxLength={10000}
                    onChange={(event) => update({ text: event.target.value })}
                  />
                </label>
                <label className={styles.field}>
                  <span>Font family</span>
                  <select
                    value={selected.fontFamily}
                    onChange={(event) => update({ fontFamily: event.target.value })}
                  >
                    {[
                      'Arial',
                      'Georgia',
                      'Times New Roman',
                      'Courier New',
                      'Verdana',
                      'Trebuchet MS',
                    ].map((font) => (
                      <option key={font}>{font}</option>
                    ))}
                  </select>
                </label>
                <div className={styles.fieldGrid}>
                  <Numeric
                    label="Font size"
                    value={selected.fontSize}
                    min={6}
                    max={512}
                    onChange={(fontSize) => update({ fontSize })}
                  />
                  <label className={styles.field}>
                    <span>Font weight</span>
                    <select
                      value={selected.fontWeight}
                      onChange={(event) => update({ fontWeight: Number(event.target.value) })}
                    >
                      <option value={400}>Regular</option>
                      <option value={600}>Semibold</option>
                      <option value={700}>Bold</option>
                    </select>
                  </label>
                </div>
                <label className={styles.field}>
                  <span>Text alignment</span>
                  <select
                    value={selected.textAlign}
                    onChange={(event) =>
                      update({ textAlign: event.target.value as ImageLayer['textAlign'] })
                    }
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </label>
              </>
            )}
            {selected.kind !== 'image' && (
              <>
                {['text', 'rect', 'ellipse'].includes(selected.kind) && (
                  <>
                    <Color
                      label="Fill color"
                      value={selected.fill}
                      onChange={(fill) => update({ fill })}
                    />
                    {selected.kind !== 'text' && (
                      <label className={styles.check}>
                        <input
                          type="checkbox"
                          checked={selected.fill !== 'transparent'}
                          onChange={(event) =>
                            update({ fill: event.target.checked ? '#ff6b00' : 'transparent' })
                          }
                        />
                        Fill shape
                      </label>
                    )}
                  </>
                )}
                <Color
                  label="Stroke color"
                  value={selected.stroke}
                  onChange={(stroke) => update({ stroke })}
                />
                <Numeric
                  label={selected.kind === 'text' ? 'Text outline width' : 'Stroke width'}
                  value={selected.strokeWidth}
                  min={0}
                  max={100}
                  onChange={(strokeWidth) => update({ strokeWidth })}
                />
              </>
            )}
            {selected.kind === 'image' && (
              <>
                <label className={styles.field}>
                  <span>Photo filter</span>
                  <select
                    value={selected.filter}
                    onChange={(event) => update({ filter: event.target.value })}
                  >
                    {IMAGE_EDITOR_FILTERS.map((filter) => (
                      <option key={filter} value={filter}>
                        {filter[0]!.toUpperCase() + filter.slice(1)}
                      </option>
                    ))}
                  </select>
                </label>
                {(['brightness', 'contrast', 'saturation', 'blur'] as const).map((key) => (
                  <label className={styles.field} key={key}>
                    <span>
                      {key[0]!.toUpperCase() + key.slice(1)} {selected[key]}
                      {key === 'blur' ? 'px' : '%'}
                    </span>
                    <input
                      type="range"
                      aria-label={key[0]!.toUpperCase() + key.slice(1)}
                      min={0}
                      max={key === 'blur' ? 30 : 200}
                      value={selected[key]}
                      onChange={(event) => update({ [key]: Number(event.target.value) })}
                    />
                  </label>
                ))}
                <div className={styles.actionGrid}>
                  <button type="button" onClick={() => update({ flipX: !selected.flipX })}>
                    Flip horizontal
                  </button>
                  <button type="button" onClick={() => update({ flipY: !selected.flipY })}>
                    Flip vertical
                  </button>
                  <button
                    type="button"
                    onClick={() => update({ rotation: (selected.rotation + 90) % 360 })}
                  >
                    Rotate image 90°
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      update({
                        brightness: 100,
                        contrast: 100,
                        saturation: 100,
                        blur: 0,
                        filter: 'none',
                      })
                    }
                  >
                    Reset adjustments
                  </button>
                </div>
              </>
            )}
          </fieldset>
          {selected.locked && (
            <p className={styles.hint}>Unlock this layer in the list to change its contents.</p>
          )}
        </Section>
      )}
      <Section title={screenshot ? 'Screenshot composition' : 'Canvas & background'}>
        <div className={styles.fieldGrid}>
          <Numeric label="Canvas width" value={width} min={1} max={8192} onChange={setWidth} />
          <Numeric label="Canvas height" value={height} min={1} max={8192} onChange={setHeight} />
        </div>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={scaleLayers}
            onChange={(event) => setScaleLayers(event.target.checked)}
          />
          Scale layers with canvas
        </label>
        <button
          type="button"
          className={styles.wideButton}
          onClick={() => onResize(width, height, scaleLayers)}
        >
          Apply canvas size
        </button>
        <div className={styles.actionGrid}>
          <button type="button" onClick={() => onRotateScene(false)}>
            Rotate canvas −90°
          </button>
          <button type="button" onClick={() => onRotateScene(true)}>
            Rotate canvas +90°
          </button>
          <button type="button" onClick={() => onFlipScene('horizontal')}>
            Flip canvas horizontally
          </button>
          <button type="button" onClick={() => onFlipScene('vertical')}>
            Flip canvas vertically
          </button>
        </div>
        <label className={styles.field}>
          <span>Background</span>
          <select
            value={scene.background}
            onChange={(event) =>
              onSceneChange({ background: event.target.value as ImageScene['background'] })
            }
          >
            <option value="transparent">Transparent</option>
            <option value="solid">Solid color</option>
            <option value="gradient">Gradient</option>
          </select>
        </label>
        {scene.background !== 'transparent' && (
          <Color
            label="Background color"
            value={scene.color}
            onChange={(color) => onSceneChange({ color })}
          />
        )}
        {scene.background === 'gradient' && (
          <>
            <Color
              label="Second background color"
              value={scene.secondColor}
              onChange={(secondColor) => onSceneChange({ secondColor })}
            />
            <Numeric
              label="Gradient angle"
              value={scene.gradientAngle}
              min={0}
              max={360}
              onChange={(gradientAngle) => onSceneChange({ gradientAngle })}
            />
          </>
        )}
        <div className={styles.fieldGrid}>
          <Numeric
            label="Padding"
            value={scene.padding}
            min={0}
            max={512}
            onChange={(padding) => onSceneChange({ padding })}
          />
          <Numeric
            label="Corner radius"
            value={scene.radius}
            min={0}
            max={256}
            onChange={(radius) => onSceneChange({ radius })}
          />
          <Numeric
            label="Shadow"
            value={scene.shadow}
            min={0}
            max={100}
            onChange={(shadow) => onSceneChange({ shadow })}
          />
        </div>
        <label className={styles.field}>
          <span>Window frame</span>
          <select
            value={scene.frame}
            onChange={(event) =>
              onSceneChange({ frame: event.target.value as ImageScene['frame'] })
            }
          >
            <option value="none">None</option>
            <option value="browser">Browser</option>
            <option value="macos">macOS</option>
          </select>
        </label>
        {scene.frame !== 'none' && (
          <label className={styles.field}>
            <span>Frame title</span>
            <input
              value={scene.frameTitle}
              maxLength={100}
              onChange={(event) => onSceneChange({ frameTitle: event.target.value })}
            />
          </label>
        )}
      </Section>
    </aside>
  )
}
