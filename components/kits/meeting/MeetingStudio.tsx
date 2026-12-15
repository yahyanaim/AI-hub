'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph, type FacetedGlyphKind } from '@/components/ui/FacetedGlyph'
import { getKit, kitHref } from '@/lib/kits/catalog'
import type { Kit } from '@/lib/kits/types'
import { cn } from '@/lib/utils'
import {
  canSubtitle as hasTimings,
  localInsights,
  metrics,
  newMeeting,
  sections,
  time,
  transcriptText,
  type Section,
} from '@/lib/kits/meeting/model'
import type { Language, Model } from '@/lib/kits/meeting/transcription'
import type { Format } from '@/lib/kits/meeting/export'
import type { Recording } from '@/lib/kits/meeting/recorder'
import { KitActions } from '../KitActions'
import { useMeeting } from './useMeeting'
import styles from './meeting.module.css'

const button = 'liquid-glass-control ' + styles.btn
const accent = 'liquid-glass-btn-accent ' + styles.btn
const panel = 'liquid-glass-control ' + styles.panel
const icons = {
  summary: 'file',
  actions: 'check-circle',
  decisions: 'balance',
  questions: 'question',
} as const
type Modal = 'history' | 'settings' | 'record' | 'import' | 'text' | 'cloud' | 'info' | 'subtitles'
const related = ['voice-recorder', 'screen-recorder', 'audio-trimmer', 'audio-waveform']

// Isolate timer updates from the editable transcript, which may contain many rows.
function Elapsed({ recording }: { recording: Recording }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setSeconds(Math.floor(recording.seconds())), 250)
    return () => clearInterval(timer)
  }, [recording])
  return <bdi dir="ltr">{time(seconds)}</bdi>
}

function Wave({ analyser, paused }: { analyser?: AnalyserNode; paused: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')
    if (!ctx) return
    const values = new Uint8Array(analyser?.fftSize || 512)
    const bars = new Array<number>(86).fill(0)
    let id = 0,
      last = 0
    function draw(now: number) {
      if (analyser && !paused) id = requestAnimationFrame(draw)
      if (now && now - last < 45) return
      last = now
      let peak = 0
      if (analyser && !paused) {
        analyser.getByteTimeDomainData(values)
        for (const value of values) peak = Math.max(peak, Math.abs(value - 128) / 128)
      }
      bars.shift()
      bars.push(Math.sqrt(peak))
      ctx!.clearRect(0, 0, 860, 80)
      ctx!.fillStyle = '#ff7b13'
      for (let i = 0; i < bars.length; i++) {
        const h = 4 + bars[i]! * 74
        ctx!.fillRect(i * 10, 40 - h / 2, 5, h)
      }
    }
    draw(0)
    return () => cancelAnimationFrame(id)
  }, [analyser, paused])
  return (
    <canvas
      className={styles.wave}
      aria-label="Audio waveform"
      ref={canvas}
      width={860}
      height={80}
    />
  )
}

export default function MeetingStudio({ kit }: { kit: Kit }) {
  const studio = useMeeting()
  const { meeting, recording, working, pending, locked, audioUrl, setError } = studio
  const { transcript, bookmarks } = meeting
  const [modal, setModal] = useState<Modal>()
  const [rtl, setRtl] = useState(false)
  const [input, setInput] = useState('')
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [section, setSection] = useState<Section>('summary')
  const [expanded, setExpanded] = useState(false)
  const [full, setFull] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [activeTab, setActiveTab] = useState('record')
  const [cloud, setCloud] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const root = useRef<HTMLElement>(null)
  const player = useRef<HTMLAudioElement>(null)

  const list = useRef<HTMLDivElement>(null)
  const t = (en: string, ar: string) => (rtl ? ar : en)
  const labels = {
    summary: t('Summary', 'الملخص'),
    actions: t('Action Items', 'المهام'),
    decisions: t('Decisions', 'القرارات'),
    questions: t('Questions', 'الأسئلة'),
  }
  const insights = useMemo(
    () => meeting.cloud || localInsights(transcript),
    [meeting.cloud, transcript],
  )
  const stats = useMemo(() => metrics(transcript), [transcript])
  const total = recording ? (
    <Elapsed recording={recording} />
  ) : meeting.duration === null ? null : (
    time(meeting.duration)
  )
  const hasText = transcript.some((s) => s.text.trim())
  const unavailable = t('Unavailable', 'غير متاح')
  const status = recording
    ? studio.paused
      ? t('Paused', 'متوقف مؤقتًا')
      : t('Recording', 'جارٍ التسجيل')
    : meeting.audio
      ? t('Recorded', 'مسجّل')
      : t('Ready', 'جاهز')
  const canShare = !!navigator.mediaDevices?.getDisplayMedia
  const titles = {
    history: t('Meeting history', 'سجل الاجتماعات'),
    settings: t('Settings', 'الإعدادات'),
    record: t('Record meeting', 'تسجيل اجتماع'),
    import: t('Transcribe & import', 'تفريغ واستيراد'),
    text: t('Analyze text', 'تحليل النص'),
    cloud: t('Analyze with NVIDIA', 'تحليل باستخدام NVIDIA'),
    info: t('Processing & privacy', 'المعالجة والخصوصية'),
    subtitles: t('Export subtitles', 'تصدير الترجمة'),
  }
  useEffect(() => {
    if (!modal) {
      dialog.current?.close()
      return
    }
    dialog.current?.showModal()
    if (modal === 'record' || modal === 'settings') {
      navigator.mediaDevices
        ?.enumerateDevices?.()
        .then((items) =>
          setDevices(items.filter((item) => item.kind === 'audioinput' && item.deviceId)),
        )
        .catch(() => {})
    }
  }, [modal])
  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === root.current)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])
  useEffect(() => {
    if (list.current && (recording || working)) list.current.scrollTop = list.current.scrollHeight
  }, [recording, working, transcript.length])
  useEffect(() => {
    setSection('summary')
    setExpanded(false)
  }, [meeting.id])
  const message = (e: unknown) => setError(e instanceof Error ? e.message : String(e))
  function show(next: Modal) {
    setError('')
    if (next === 'history') void studio.list()
    if (next === 'text') setInput('')
    setModal(next)
  }
  function seek(start: number) {
    const el = player.current
    if (!el) return
    el.currentTime = start
    void el.play().catch(message)
  }
  async function save(format: Format | 'audio') {
    setExporting(true)
    setError('')
    try {
      const { exportMeeting, download } = await import('@/lib/kits/meeting/export')
      if (format === 'audio') {
        const audio = meeting.audio!
        const ext = audio instanceof File ? audio.name.split('.').pop()?.toLowerCase() : ''
        download(
          audio,
          meeting.name,
          ext && /^(mp3|mp4|m4a|wav|webm|ogg|aac|flac)$/.test(ext) ? ext : undefined,
        )
      } else download(await exportMeeting(meeting, insights, format), meeting.name, format)
      setModal(undefined)
    } catch (e) {
      message(e)
    } finally {
      setExporting(false)
    }
  }
  async function importFile(file: File) {
    try {
      const name = file.name.replace(/\.[^.]+$/, '').slice(0, 96)
      if (/\.(srt|vtt|txt|md)$/i.test(file.name)) {
        if (file.size > 480000) throw new Error('Choose a smaller transcript.')
        studio.importText(await file.text(), name)
      } else void studio.importAudio(file, name)
      setModal(undefined)
    } catch (e) {
      message(e)
    }
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      studio.setStatus(t('Copied', 'تم النسخ'))
    } catch {
      setError('Clipboard unavailable. Select the text and copy it manually.')
    }
  }
  function icon(
    Icon: FacetedGlyphKind,
    name: string,
    onClick: () => void,
    disabled = false,
    extra = '',
  ) {
    return (
      <button
        type="button"
        aria-label={name}
        title={name}
        className={cn(button, styles.icon, extra)}
        disabled={disabled}
        onClick={onClick}
      >
        <FacetedGlyph kind={Icon} size={17} onAccent={Icon === 'stop'} />
      </button>
    )
  }
  const cards: [FacetedGlyphKind, string, React.ReactNode][] = [
    ['users', t('Participants', 'المشاركون'), stats.speakers],
    ['bar-chart', t('Your talk time', 'نسبة حديثك'), stats.talk === null ? null : stats.talk + '%'],
    [
      'waveform',
      t('Speaking pace', 'سرعة الحديث'),
      stats.pace === null ? null : stats.pace + t(' WPM', ' كلمة/د'),
    ],
    ['message', labels.questions, stats.questions],
    ['clock', t('Total duration', 'المدة الإجمالية'), total],
  ]
  const activeSections: Section[] = section === 'summary' ? ['summary', 'actions'] : [section]
  const canSubtitle = hasText && hasTimings(transcript)
  const tabs = [
    { id: 'record', label: titles.record, icon: 'target', run: () => show('record') },
    { id: 'import', label: titles.import, icon: 'upload', run: () => show('import') },
    { id: 'text', label: titles.text, icon: 'sparkles', run: () => show('text') },
  ] as const
  const alert = studio.error && (
    <div className={styles.alert} role="alert">
      {studio.error}
      <button aria-label="Dismiss error" onClick={() => setError('')}>
        <FacetedGlyph kind="close" size={16} />
      </button>
    </div>
  )
  const speechSettings = (
    <>
      <label>
        {t('Spoken language', 'لغة الحديث')}
        <select
          disabled={locked}
          value={studio.language}
          onChange={(e) => studio.setLanguage(e.target.value as Language)}
        >
          <option value="english">English</option>
          <option value="french">Français</option>
          <option value="arabic">العربية</option>
        </select>
      </label>
      <label>
        {t('Whisper model', 'نموذج Whisper')}
        <select
          disabled={locked}
          value={studio.model}
          onChange={(e) => studio.setModel(e.target.value as Model)}
        >
          <option value="tiny">Tiny · 41 MB</option>
          <option value="base">Base · 77 MB</option>
        </select>
      </label>
      <p>
        {t(
          'Review names and dates. Base uses more memory and may improve accuracy.',
          'تحقق من الأسماء والتواريخ. قد يحسّن Base الدقة ويستخدم ذاكرة أكثر.',
        )}
      </p>
    </>
  )
  const settings = (
    <>
      {speechSettings}
      <label>
        {t('Microphone', 'الميكروفون')}
        <select
          disabled={locked}
          value={studio.device}
          onChange={(e) => studio.setDevice(e.target.value)}
        >
          <option value="">{t('System default', 'الافتراضي')}</option>
          {devices.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || 'Microphone ' + (i + 1)}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          disabled={locked || !canShare}
          checked={studio.system}
          onChange={(e) => studio.setSystem(e.target.checked)}
        />
        {t('Include shared tab or system audio', 'تضمين صوت النظام أو التبويب')}{' '}
        {!canShare && ' · ' + unavailable}
      </label>
      <label>
        <input
          type="checkbox"
          disabled={locked}
          checked={studio.live}
          onChange={(e) => studio.setLive(e.target.checked)}
        />
        {t('Transcribe live with local Whisper', 'تفريغ مباشر مع Whisper محليًا')}
      </label>
      <p>
        {t(
          'Whisper downloads model files from Hugging Face on first use. Audio stays on this device. Live captions arrive in short batches.',
          'يتم تنزيل نموذج Whisper من Hugging Face عند أول استخدام. يبقى الصوت على جهازك ويظهر النص على دفعات.',
        )}
      </p>
    </>
  )
  return (
    <section
      ref={root}
      className={styles.studio}
      dir={rtl ? 'rtl' : 'ltr'}
      lang={rtl ? 'ar' : 'en'}
      aria-label="Meeting Studio"
    >
      <header className={styles.header}>
        <span className={cn('liquid-glass-control', styles.logo)}>
          <FacetedGlyph kind="meeting-camera" size={30} />
        </span>
        <div className={styles.title}>
          <h1>Meeting Studio</h1>
          <p>
            {t(
              'Record, transcribe and analyze meetings with AI',
              'سجّل الاجتماعات وحوّلها إلى نص وحلّلها بالذكاء الاصطناعي',
            )}
          </p>
        </div>
        <div className={styles.headerButtons}>
          <button className={button} disabled={locked} onClick={() => show('history')}>
            <FacetedGlyph kind="calendar" />
            {titles.history}
          </button>
          <button className={button} onClick={() => show('settings')}>
            <FacetedGlyph kind="settings" />
            {titles.settings}
          </button>
          {document.fullscreenEnabled &&
            icon(
              full ? 'collapse' : 'expand',
              full ? 'Exit fullscreen' : 'Full screen',
              () =>
                void (full ? document.exitFullscreen() : root.current!.requestFullscreen()).catch(
                  message,
                ),
            )}
        </div>
      </header>
      <div className={styles.body}>
        <div className={styles.modes}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={activeTab === tab.id ? accent : button}
              aria-pressed={activeTab === tab.id}
              disabled={locked}
              onClick={() => {
                setActiveTab(tab.id)
                tab.run()
              }}
            >
              <FacetedGlyph kind={tab.icon} onAccent={activeTab === tab.id} />
              {tab.label}
            </button>
          ))}
          <div className={styles.processing}>
            <span>{t('Processing', 'المعالجة')}</span>
            <select
              aria-label="Analysis provider"
              disabled={locked}
              className={button}
              value={cloud ? 'cloud' : 'local'}
              onChange={(e) => {
                setCloud(e.target.value === 'cloud')
                if (e.target.value === 'local' && meeting.cloud) studio.update({ cloud: undefined })
              }}
            >
              <option value="local">{studio.live ? '●  Local (Whisper)' : '●  Local'}</option>
              <option value="cloud">NVIDIA · {t('text only', 'النص فقط')}</option>
            </select>
            {icon('info', titles.info, () => show('info'))}
          </div>
        </div>
        {!modal && alert}
        {studio.storageError && (
          <p role="alert" className={styles.alert}>
            {studio.storageError}
          </p>
        )}
        <div className={cn(panel, styles.transport)}>
          <span className={styles.indicator} data-active={!!recording && !studio.paused}>
            {status}
          </span>
          <strong dir="ltr">{total ?? '00:00:00'}</strong>
          <Wave analyser={recording?.analyser} paused={studio.paused} />
          <div className={styles.controls}>
            {icon(
              studio.muted ? 'mic-off' : 'mic',
              recording ? (studio.muted ? 'Unmute microphone' : 'Mute microphone') : titles.record,
              () => (recording ? studio.mute() : show('record')),
              locked && !recording,
              styles.orange,
            )}
            {icon(
              'monitor',
              t('System audio settings', 'إعدادات صوت النظام'),
              () => show('settings'),
              false,
              studio.system ? styles.orange : '',
            )}
            {icon(
              studio.paused ? 'play' : 'pause',
              studio.paused ? 'Resume' : 'Pause',
              studio.pause,
              !recording,
            )}
            {icon('stop', 'Stop recording', () => recording?.stop(), !recording, styles.stop)}
            {icon(
              'bookmark',
              'Bookmark moment',
              () => studio.update({ bookmarks: [...bookmarks, recording!.seconds()] }),
              !recording || studio.paused,
            )}
          </div>
        </div>
        <div className={styles.metrics}>
          {cards.map(([Icon, name, value]) => (
            <div className={panel} key={name}>
              <FacetedGlyph kind={Icon} />
              <div>
                {name}
                <strong data-missing={value === null}>{value ?? unavailable}</strong>
              </div>
            </div>
          ))}
        </div>
        <div className={styles.columns} data-expanded={expanded}>
          <section className={cn(panel, styles.column)}>
            <div className={styles.heading}>
              <h2>{t('Live Transcript', 'النص المباشر')}</h2>
              {icon('download', 'Export transcript', () => void save('txt'), !hasText || exporting)}
              {icon(
                'copy',
                'Copy transcript',
                () => void copy(transcriptText(transcript)),
                !hasText,
              )}
              {icon(expanded ? 'collapse' : 'expand', 'Toggle transcript width', () =>
                setExpanded(!expanded),
              )}
            </div>
            {audioUrl && (
              <div className={styles.audio}>
                <audio controls ref={player} src={audioUrl} preload="metadata" />
                {icon('download', 'Download recording', () => void save('audio'), exporting)}
              </div>
            )}
            <div ref={list} className={styles.scroll}>
              {!transcript.length && (
                <div className={styles.empty}>
                  <FacetedGlyph kind="waveform" size={32} />
                  <p>
                    {recording
                      ? t('Waiting for speech…', 'بانتظار الحديث…')
                      : t(
                          'Record a meeting or import a transcript.',
                          'سجّل اجتماعًا أو استورد نصًا.',
                        )}
                  </p>
                  {!locked && (
                    <button className={button} onClick={() => show('import')}>
                      <FacetedGlyph kind="upload" />
                      {titles.import}
                    </button>
                  )}
                </div>
              )}
              {transcript.map((row, i) => (
                <div key={i} className={styles.line}>
                  <span dir="ltr">{row.start === null ? '—' : time(row.start)}</span>
                  <input
                    className={styles.speaker}
                    data-color={
                      /^(you|me|moi|أنا|أنت)$/iu.test(row.speaker)
                        ? 0
                        : 1 + (Array.from(row.speaker).reduce((n, c) => n + c.charCodeAt(0), 0) % 3)
                    }
                    dir="auto"
                    aria-label={'Speaker ' + (i + 1)}
                    placeholder={t('Speaker', 'المتحدث')}
                    maxLength={40}
                    value={row.speaker}
                    readOnly={working && !recording}
                    onChange={(e) =>
                      studio.edit(
                        transcript.map((s, j) => (i === j ? { ...s, speaker: e.target.value } : s)),
                      )
                    }
                  />
                  <textarea
                    dir="auto"
                    aria-label={'Transcript line ' + (i + 1)}
                    rows={Math.min(10, Math.ceil(row.text.length / 48) || 1)}
                    value={row.text}
                    readOnly={working && !recording}
                    onChange={(e) =>
                      studio.edit(
                        transcript.map((s, j) => (i === j ? { ...s, text: e.target.value } : s)),
                      )
                    }
                  />
                  {row.start !== null &&
                    icon('play', 'Play at ' + time(row.start), () => seek(row.start!), !audioUrl)}
                </div>
              ))}
            </div>
            {!!bookmarks.length && (
              <div className={styles.marks}>
                {bookmarks.map((stamp, i) => (
                  <button
                    key={i}
                    className={button}
                    disabled={!audioUrl}
                    onClick={() => seek(stamp)}
                  >
                    <FacetedGlyph kind="bookmark" />
                    {time(stamp)}
                  </button>
                ))}
              </div>
            )}
            <div className={styles.progress} role="status">
              <FacetedGlyph kind="waveform" />
              {studio.status ||
                (recording ? status : t('On-device processing', 'المعالجة على الجهاز'))}
              {(working || pending) && (
                <button className={button} onClick={studio.cancel}>
                  {t('Cancel', 'إلغاء')}
                </button>
              )}
            </div>
          </section>
          {!expanded && (
            <section className={cn(panel, styles.column)}>
              <div className={styles.heading}>
                <FacetedGlyph kind="sparkles" className={styles.orange} />
                <h2>{t('AI Insights', 'تحليل الاجتماع')}</h2>
                {cloud && (
                  <button
                    disabled={!hasText || locked}
                    className={button}
                    onClick={() => show('cloud')}
                  >
                    {titles.cloud}
                  </button>
                )}
                <small>{meeting.cloud ? 'NVIDIA' : t('Local · Extractive', 'استخراج محلي')}</small>
              </div>
              <div className={styles.sections}>
                {sections.map((key) => {
                  const Icon = icons[key]
                  return (
                    <button
                      className={button}
                      key={key}
                      aria-pressed={section === key}
                      onClick={() => setSection(key)}
                    >
                      <FacetedGlyph kind={Icon} />
                      {labels[key]}
                    </button>
                  )
                })}
              </div>
              <div className={styles.scroll}>
                {activeSections.map((key) => (
                  <article className={styles.insight} key={key} data-summary={key === 'summary'}>
                    <div>
                      <h3>
                        {key === 'summary' ? t('Meeting Summary', 'ملخص الاجتماع') : labels[key]}
                      </h3>
                      {icon(
                        key === 'actions' ? 'checklist' : 'copy',
                        'Copy ' + labels[key],
                        () => void copy(insights[key].join('\n')),
                        !insights[key].length,
                      )}
                    </div>
                    {!insights[key].length && (
                      <p className={styles.dim}>
                        {hasText
                          ? t('No matching statements found.', 'لم يُعثر على عبارات مطابقة.')
                          : t('Awaiting transcript', 'بانتظار النص')}
                      </p>
                    )}
                    {insights[key].map((value) =>
                      key === 'actions' ? (
                        <label key={value} dir="auto">
                          <input
                            type="checkbox"
                            checked={meeting.checked.includes(value)}
                            onChange={(e) =>
                              studio.update({
                                checked: e.target.checked
                                  ? [...meeting.checked, value]
                                  : meeting.checked.filter((v) => v !== value),
                              })
                            }
                          />
                          {value}
                        </label>
                      ) : (
                        <p dir="auto" key={value}>
                          {value}
                        </p>
                      ),
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
        <footer className={cn(panel, styles.footer)}>
          <label>
            <FacetedGlyph kind="calendar" />
            <input
              dir="auto"
              value={meeting.name}
              maxLength={96}
              aria-label="Meeting name"
              onChange={(e) => studio.update({ name: e.target.value })}
              onBlur={() => {
                if (!meeting.name.trim()) studio.update({ name: 'Meeting' })
              }}
            />
            <FacetedGlyph kind="edit" size={15} />
          </label>
          {icon('chevron-down', 'Open meeting history', () => show('history'), locked)}
          <div className={styles.exports}>
            <button
              className={button}
              disabled={!canSubtitle || exporting}
              title={!canSubtitle ? 'Requires timed captions' : undefined}
              onClick={() => show('subtitles')}
            >
              SRT/VTT
              <FacetedGlyph kind="file" />
            </button>
            {(['json', 'docx', 'pdf', 'md'] as const).map((f, i) => (
              <button
                key={f}
                className={button}
                disabled={!hasText || exporting}
                onClick={() => void save(f)}
              >
                {['JSON', 'Word', 'PDF', 'Markdown'][i]}
                <FacetedGlyph kind="file" />
              </button>
            ))}
          </div>
        </footer>
      </div>
      <dialog
        ref={dialog}
        aria-label={modal && titles[modal]}
        className={styles.dialog}
        onCancel={() => setModal(undefined)}
      >
        {modal && (
          <>
            <div className={styles.heading}>
              <h2>{titles[modal]}</h2>
              {icon('close', 'Close', () => setModal(undefined))}
            </div>
            <div className={styles.form}>
              {alert}
              {(modal === 'settings' || modal === 'record') && settings}
              {modal === 'settings' && (
                <>
                  <label>
                    Interface
                    <select
                      value={rtl ? 'ar' : 'en'}
                      onChange={(e) => setRtl(e.target.value === 'ar')}
                    >
                      <option value="en">English</option>
                      <option value="ar">العربية</option>
                    </select>
                  </label>
                  <KitActions kit={kit} />
                  <strong>{t('Related tools', 'أدوات ذات صلة')}</strong>
                  <div className={styles.links}>
                    {related.map((slug) => {
                      const item = getKit(slug)!
                      return (
                        <Link key={slug} href={kitHref(item)} prefetch={false} target="_blank">
                          {item.name}
                        </Link>
                      )
                    })}
                  </div>
                  <button className={accent} onClick={() => setModal(undefined)}>
                    {t('Done', 'تم')}
                  </button>
                </>
              )}
              {modal === 'record' && (
                <>
                  <p>
                    {t(
                      'Get consent from everyone before recording. Only audio is recorded. Meetings are saved in this browser. Maximum 1 hour or 48 MB. Shared audio depends on your browser and the chosen tab.',
                      'احصل على موافقة الجميع أولًا. يُحفظ الصوت فقط في هذا المتصفح لمدة ساعة أو 48 ميغابايت كحد أقصى. يعتمد صوت النظام على المتصفح والتبويب.',
                    )}
                  </p>
                  <button
                    className={accent}
                    onClick={() => {
                      setModal(undefined)
                      void studio.record()
                    }}
                  >
                    <FacetedGlyph kind="target" onAccent />
                    {t('I have consent · Start recording', 'حصلت على الموافقة، ابدأ التسجيل')}
                  </button>
                </>
              )}
              {modal === 'import' && (
                <>
                  <p>
                    {t(
                      'Import TXT, Markdown, SRT or WebVTT. Audio up to 1 hour or 48 MB is transcribed locally with Whisper. The first use downloads model files from Hugging Face.',
                      'استورد نصًا أو ترجمات أو تسجيلًا حتى ساعة أو 48 ميغابايت. يُنزّل نموذج Whisper من Hugging Face عند أول استخدام.',
                    )}
                  </p>
                  {speechSettings}
                  <input
                    aria-label="Import audio or transcript"
                    type="file"
                    accept=".txt,.md,.srt,.vtt,audio/*,video/mp4,video/webm"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (f) void importFile(f)
                    }}
                  />
                  {meeting.audio && (
                    <button
                      className={button}
                      onClick={() => {
                        setModal(undefined)
                        void studio.importAudio(meeting.audio!)
                      }}
                    >
                      {t(
                        'Transcribe saved audio as a new meeting',
                        'تفريغ الصوت المحفوظ في اجتماع جديد',
                      )}
                    </button>
                  )}
                  <button className={button} onClick={() => show('text')}>
                    {t('Paste transcript', 'لصق النص')}
                  </button>
                </>
              )}
              {modal === 'text' && (
                <>
                  <textarea
                    rows={8}
                    maxLength={120000}
                    aria-label="Transcript text"
                    dir="auto"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={t(
                      'Paste a transcript. Use one line per speaker, optionally starting with [hh:mm:ss] Name: …',
                      'ألصق نص الاجتماع. ضع كل متحدث في سطر منفصل.',
                    )}
                  />
                  <button
                    className={accent}
                    disabled={!input.trim()}
                    onClick={() => {
                      try {
                        studio.importText(input, newMeeting().name)
                        setInput('')
                        setModal(cloud ? 'cloud' : undefined)
                      } catch (e) {
                        message(e)
                      }
                    }}
                  >
                    {t('Analyze as new meeting', 'تحليل كاجتماع جديد')}
                  </button>
                </>
              )}
              {modal === 'cloud' && (
                <>
                  <p>
                    {t(
                      'Send this transcript and speaker labels to AIHubTools and NVIDIA for one analysis? No audio will be sent. Sign-in and AI usage limits apply.',
                      'إرسال النص وأسماء المتحدثين إلى AIHubTools وNVIDIA لتحليل واحد؟ لن يتم إرسال الصوت. يلزم تسجيل الدخول وتطبق حدود الاستخدام.',
                    )}
                  </p>
                  <button
                    className={accent}
                    onClick={() => {
                      setModal(undefined)
                      void studio.cloud()
                    }}
                  >
                    {t('Send transcript once', 'إرسال النص مرة واحدة')}
                  </button>
                  <button
                    className={button}
                    onClick={() => {
                      setCloud(false)
                      setModal(undefined)
                    }}
                  >
                    {t('Keep local', 'متابعة محليًا')}
                  </button>
                </>
              )}
              {modal === 'info' && (
                <>
                  <p>
                    {t(
                      'Local analysis selects key sentences and looks for explicit tasks, decisions and question marks. Review the matches. NVIDIA receives text only after you confirm.',
                      'يستخرج التحليل المحلي أهم الجمل والمهام والقرارات وعلامات الاستفهام. راجع النتائج. يستقبل NVIDIA النص بعد موافقتك فقط.',
                    )}
                  </p>
                  <p>
                    {t(
                      'Whisper does not identify people. Edit speaker labels manually. Label yourself “You”. Speaker count uses complete labels. Pace and talk time require non-overlapping, timed speech. SRT/VTT needs start and end times.',
                      'أدخل أسماء المتحدثين يدويًا وسمِّ نفسك «أنا». يتطلب عدد المشاركين أسماء مكتملة. تتطلب السرعة والنسبة أوقاتًا غير متداخلة. يتطلب تصدير الترجمة أوقات البداية والنهاية.',
                    )}
                  </p>
                  <p>
                    {t(
                      'History is available to anyone using this browser profile. Delete it from Meeting history.',
                      'يمكن لأي شخص يستخدم ملف المتصفح الوصول إلى السجل. يمكنك حذفه من سجل الاجتماعات.',
                    )}
                  </p>
                </>
              )}
              {modal === 'history' && (
                <>
                  <button
                    className={accent}
                    onClick={() => {
                      studio.replace(newMeeting())
                      setModal(undefined)
                    }}
                  >
                    <FacetedGlyph kind="plus" onAccent />
                    {t('New meeting', 'اجتماع جديد')}
                  </button>
                  {!studio.records.length && (
                    <p>{t('No meetings saved on this browser.', 'لا توجد اجتماعات محفوظة.')}</p>
                  )}
                  {studio.records.map((item) => (
                    <div className={styles.historyRow} key={item.id}>
                      <button
                        className={button}
                        onClick={() =>
                          void studio
                            .open(item.id)
                            .then(() => {
                              setModal(undefined)
                              setCloud(false)
                            })
                            .catch(message)
                        }
                      >
                        <bdi>{item.name}</bdi>
                        <small>{new Date(item.created).toLocaleString()}</small>
                      </button>
                      {icon('trash', 'Delete ' + item.name, () => {
                        if (
                          confirm(
                            t(
                              'Delete this meeting and its recording?',
                              'حذف هذا الاجتماع وتسجيله؟',
                            ),
                          )
                        )
                          void studio.remove(item.id).catch(message)
                      })}
                    </div>
                  ))}
                  {!!studio.records.length && (
                    <button
                      className={button}
                      onClick={() => {
                        if (
                          confirm(
                            t(
                              'Permanently delete all local meetings and recordings?',
                              'حذف جميع الاجتماعات والتسجيلات المحلية نهائيًا؟',
                            ),
                          )
                        )
                          void studio.remove().catch(message)
                      }}
                    >
                      <FacetedGlyph kind="trash" />
                      {t('Delete all meetings', 'حذف كل الاجتماعات')}
                    </button>
                  )}
                </>
              )}
              {modal === 'subtitles' &&
                (['srt', 'vtt'] as const).map((f) => (
                  <button
                    key={f}
                    className={button}
                    disabled={exporting}
                    onClick={() => void save(f)}
                  >
                    <FacetedGlyph kind="download" />
                    {f.toUpperCase()}
                  </button>
                ))}
            </div>
          </>
        )}
      </dialog>
    </section>
  )
}
