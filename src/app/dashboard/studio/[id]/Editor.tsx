'use client';

import { useActionState } from 'react';
import { MAX_SERVICES, SOCIAL_KINDS, type Fields } from '@/lib/studio-form';
import { discardDraft, publish, saveDraft, unpublish, type EditorState, type PublishState } from '../actions';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SOCIAL_LABELS = { linkedin: 'LinkedIn', x: 'X', instagram: 'Instagram' } as const;

type Props = { id: string; version: string; initial: Fields; themes: { id: string; name: string }[]; zones: string[] };

export function Editor({ id, version, initial, themes, zones }: Props) {
  const [state, action, pending] = useActionState<EditorState, FormData>(saveDraft, { v: 0 });
  const current = !state.at || state.at === version; // false once the card was published, discarded or saved elsewhere
  const f = current && state.error && state.values ? state.values : initial; // a refused save keeps what was typed
  const serviceRows = Math.min(MAX_SERVICES, Object.keys(f).filter((k) => /^service\.\d+\.name$/.test(k)).length + 2);

  // Inputs are uncontrolled; `key` re-mounts them with what was submitted after each save (React resets forms).
  const text = (name: string, label: string, opts: { hint?: string; type?: string; max?: number; area?: boolean } = {}) => (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {opts.area
        ? <textarea id={name} name={name} defaultValue={f[name] ?? ''} maxLength={opts.max ?? 500} rows={3} />
        : <input id={name} name={name} type={opts.type ?? 'text'} defaultValue={f[name] ?? ''} maxLength={opts.max ?? 160} />}
      {opts.hint && <small>{opts.hint}</small>}
    </div>
  );
  const pair = (key: string, label: string, max: number, area = false) => (
    <div className="pair">
      {text(`${key}.en`, `${label} · English`, { max, area })}
      {text(`${key}.es`, `${label} · Spanish`, { max, area, hint: 'Leave blank to show the English text.' })}
    </div>
  );

  return (
    <form action={action} key={`${version}:${state.v}`} className="editor">
      <input type="hidden" name="id" value={id} />

      <fieldset>
        <legend>Look</legend>
        <div className="field">
          <label htmlFor="theme">Theme</label>
          <select id="theme" name="theme" defaultValue={f.theme}>
            {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <p className="hint">The portrait and its animation are set up by Grandeza.</p>
      </fieldset>

      <fieldset>
        <legend>Identity</legend>
        <div className="pair">{text('firstName', 'First name', { max: 80 })}{text('lastName', 'Last name', { max: 80 })}</div>
        {text('company', 'Company', { max: 80 })}
        {text('org', 'Company line in saved contacts', { max: 160 })}
        {pair('kicker', 'Line above your name', 120)}
        {pair('title', 'Title', 120)}
        {pair('positioning', 'Short description', 500, true)}
      </fieldset>

      <fieldset>
        <legend>Contact buttons</legend>
        <p className="hint">Leave a field empty to hide its button.</p>
        <div className="pair">
          {text('phone', 'Phone', { type: 'tel', max: 20, hint: 'US numbers can be typed as 702 555 0100.' })}
          {text('sms', 'Text messages', { type: 'tel', max: 20, hint: 'Leave blank to use the phone number.' })}
        </div>
        {text('email', 'Email', { type: 'email', max: 254 })}
        {text('website', 'Website', { max: 2048 })}
        {text('bookingUrl', 'Booking link', { max: 2048, hint: 'Shown as “Book a meeting”.' })}
        <div className="pair">{SOCIAL_KINDS.map((k) => text(`social.${k}`, SOCIAL_LABELS[k], { max: 2048 }))}</div>
      </fieldset>

      <fieldset>
        <legend>Services and pricing</legend>
        <p className="hint">Up to {MAX_SERVICES}. Clear a row’s name and description to remove it.</p>
        {Array.from({ length: serviceRows }, (_, i) => (
          <div className="service-row" key={i}>
            <div className="pair">
              {text(`service.${i}.name`, `Service ${i + 1}`, { max: 80 })}
              {text(`service.${i}.price`, 'Price (optional)', { max: 40, hint: 'Shown as written, e.g. From $1,500' })}
            </div>
            {pair(`service.${i}`, 'Description', 500, true)}
          </div>
        ))}
      </fieldset>

      <fieldset>
        <legend>Offer</legend>
        <label className="check">
          <input type="checkbox" name="promo.on" value="1" defaultChecked={Boolean(f['promo.on'])} /> Show an offer on the card
        </label>
        <p className="hint">It appears only between its start and end dates (both included), then disappears by itself.</p>
        {pair('promo.title', 'Headline', 80)}
        {pair('promo.body', 'Details (optional)', 300, true)}
        {pair('promo.cta', 'Button label (optional)', 40)}
        {text('promo.url', 'Button link', { max: 2048, hint: 'Where the button goes, e.g. your booking page.' })}
        <div className="pair">
          {text('promo.starts', 'Starts (optional)', { type: 'date', max: 10 })}
          {text('promo.ends', 'Ends (optional)', { type: 'date', max: 10 })}
        </div>
        <div className="field">
          <label htmlFor="promo.tz">Time zone for the dates</label>
          <select id="promo.tz" name="promo.tz" defaultValue={f['promo.tz'] || f['hours.tz'] || 'America/Los_Angeles'}>
            {zones.map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}
          </select>
        </div>
      </fieldset>

      <fieldset>
        <legend>Business hours</legend>
        <label className="check">
          <input type="checkbox" name="hours.on" value="1" defaultChecked={Boolean(f['hours.on'])} /> Show hours on the card
        </label>
        <div className="field">
          <label htmlFor="hours.tz">Time zone</label>
          <select id="hours.tz" name="hours.tz" defaultValue={f['hours.tz'] || 'America/Los_Angeles'}>
            {zones.map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}
          </select>
        </div>
        <p className="hint">Leave a day blank for closed.</p>
        <div className="week">
          {DAYS.map((day, i) => (
            <div className="day" key={day} role="group" aria-label={day}>
              <span>{day}</span>
              <input type="time" name={`hours.${i}.open`} defaultValue={f[`hours.${i}.open`] ?? ''} aria-label={`${day} opens`} />
              <input type="time" name={`hours.${i}.close`} defaultValue={f[`hours.${i}.close`] ?? ''} aria-label={`${day} closes`} />
            </div>
          ))}
        </div>
      </fieldset>

      <div className="save-bar">
        {current && state.error && <p className="notice" role="alert">{state.error}</p>}
        {current && state.saved && <p className="notice" role="status">Draft saved. Preview it, then publish when ready.</p>}
        <button className="btn primary" disabled={pending}>{pending ? 'Saving…' : 'Save draft'}</button>
      </div>
    </form>
  );
}

function Act({ id, run, label, busy, confirmText, primary }: {
  id: string; run: (p: PublishState, f: FormData) => Promise<PublishState>; label: string; busy: string; confirmText?: string; primary?: boolean;
}) {
  const [state, action, pending] = useActionState<PublishState, FormData>(run, {});
  return (
    <form action={action} onSubmit={(e) => { if (confirmText && !confirm(confirmText)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <button className={primary ? 'btn primary' : 'text-btn'} disabled={pending}>{pending ? busy : label}</button>
      {state.error && <p className="notice" role="alert">{state.error}</p>}
      {state.done && <p className="notice" role="status">{state.done}</p>}
    </form>
  );
}

export function PublishControls({ id, live, hasDraft }: { id: string; live: boolean; hasDraft: boolean }) {
  return (
    <div className="publish">
      {(hasDraft || !live) && (
        <Act id={id} run={publish} primary label={live ? 'Publish changes' : 'Publish card'} busy="Publishing…"
          confirmText={live ? 'Publish these changes to your live card?' : 'Publish this card? Anyone with the link or the NFC card will see it.'} />
      )}
      {hasDraft && <Act id={id} run={discardDraft} label="Discard draft" busy="Discarding…" confirmText="Throw away your unpublished changes?" />}
      {live && <Act id={id} run={unpublish} label="Unpublish" busy="Unpublishing…" confirmText="Take this card offline? Taps and links will show “not found” until you publish again." />}
    </div>
  );
}
