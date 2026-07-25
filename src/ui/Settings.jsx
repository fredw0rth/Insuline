// The settings screen.
//
// This screen is where every clinical value in the app comes from. Two rules shape
// all of it, and both come from brief §1.2:
//
//   1. Nothing is pre-filled. Every field starts empty and reads "Not set" until
//      the user types a number. There are no placeholder values, no "typical"
//      figures, and no examples containing plausible numbers — a wrong number that
//      looks right is worse than a blank field, because a blank field gets noticed.
//
//   2. Hints point at where a value comes from, never at what it should be. "From
//      your insulin's documentation" is help; a range is a clinical suggestion, and
//      this app does not make those.
//
// Validation here is strictly structural: is it a positive number, is the day fully
// covered, is the floor below the target. It never judges whether a value is sensible
// for a person, because it has no basis on which to do that.

import { DEFAULT_TIME_ZONE, validateBlocks } from '../time.js';
import { CLINICAL_FIELDS, settingsReadiness } from '../schema.js';
import { getSettings, saveSettings } from '../db.js';
import { Banner, NumberField, SelectField } from './components.js';
import { BlockEditor } from './BlockEditor.js';

const { useCallback, useEffect, useState } = React;

/** '' and null both mean unset. Anything non-numeric is an error, not a zero. */
function parseNumber(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return { value: null };
  const parsed = Number(String(raw).trim());
  if (!Number.isFinite(parsed)) return { value: null, error: 'Enter a number.' };
  return { value: parsed };
}

function parseBlocks(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) return null;
  return blocks.map((block) => {
    const { value } = parseNumber(block.value);
    return { startMinute: block.startMinute, endMinute: block.endMinute, value };
  });
}

export function Settings({ onSaved }) {
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState(null);

  useEffect(() => {
    getSettings().then(setForm);
  }, []);

  const set = useCallback((key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setStatus(null);
  }, []);

  if (!form) return <p className="muted">Loading…</p>;

  const readiness = settingsReadiness(form);

  function validate() {
    const found = {};

    for (const field of CLINICAL_FIELDS) {
      if (field.kind !== 'number') continue;
      const { value, error } = parseNumber(form[field.key]);
      if (error) found[field.key] = error;
      else if (value !== null && !(value > 0)) {
        found[field.key] = 'Must be greater than zero.';
      }
    }

    for (const key of ['icrBlocks', 'isfBlocks']) {
      const blocks = form[key];
      if (Array.isArray(blocks) && blocks.length > 0) {
        const label = CLINICAL_FIELDS.find((f) => f.key === key).label;
        const problems = validateBlocks(parseBlocks(blocks), label);
        if (problems.length) found[key] = problems.join(' ');
      }
    }

    const floor = parseNumber(form.correctionFloor).value;
    const target = parseNumber(form.targetGlucose).value;
    if (floor !== null && target !== null && floor >= target) {
      // Structural, not clinical: a floor at or above target would block every
      // correction the app could ever compute, which is a configuration mistake
      // rather than a judgement about the numbers themselves.
      found.correctionFloor =
        'The floor must be below your target, otherwise no correction could ever be calculated.';
    }

    const dia = parseNumber(form.diaMinutes).value;
    if (dia !== null && !Number.isInteger(dia)) {
      found.diaMinutes = 'Enter a whole number of minutes.';
    }

    setErrors(found);
    return Object.keys(found).length === 0;
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (!validate()) {
      setStatus({ tone: 'danger', text: 'Not saved — check the fields marked below.' });
      return;
    }

    const patch = {
      timeZone: form.timeZone || DEFAULT_TIME_ZONE,
      glucoseUnit: form.glucoseUnit,
      carbUnit: form.carbUnit,
      icrBlocks: parseBlocks(form.icrBlocks),
      isfBlocks: parseBlocks(form.isfBlocks),
    };
    for (const field of CLINICAL_FIELDS) {
      if (field.kind === 'number') patch[field.key] = parseNumber(form[field.key]).value;
    }

    const saved = await saveSettings(patch);
    setForm(saved);
    setStatus({ tone: 'ok', text: 'Saved.' });
    onSaved?.(saved);
  }

  return (
    <form onSubmit={onSubmit}>
      <section className="section">
        <h2 className="section__title">Setup</h2>
        {readiness.complete ? (
          <Banner tone="ok" title="All settings entered">
            <p style={{ margin: 0 }}>
              Every value the app needs is set. It will still show you the working behind any
              figure it calculates.
            </p>
          </Banner>
        ) : (
          <Banner tone="warn" title={`${readiness.missing.length} setting(s) not yet entered`}>
            <p style={{ margin: '0 0 4px' }}>
              These are blank because the app will not guess them:
            </p>
            <p style={{ margin: 0 }}>{readiness.missing.map((field) => field.label).join(', ')}.</p>
          </Banner>
        )}
        <p className="section__intro">
          Every figure below comes from you or your diabetes team. Nothing here is filled in
          automatically, and nothing is stored anywhere but this phone.
        </p>
      </section>

      <section className="section">
        <h2 className="section__title">Insulin-to-carb ratio</h2>
        <p className="section__intro">
          Grams of carbohydrate covered by one unit. Add more blocks if yours changes during
          the day.
        </p>
        <div className="card">
          <BlockEditor
            label="Insulin-to-carb ratio"
            unit="g per unit"
            blocks={form.icrBlocks}
            onChange={(blocks) => set('icrBlocks', blocks)}
          />
        </div>
        {errors.icrBlocks ? <p className="field__error">{errors.icrBlocks}</p> : null}
      </section>

      <section className="section">
        <h2 className="section__title">Insulin sensitivity factor</h2>
        <p className="section__intro">
          How far one unit is expected to drop your glucose, in {form.glucoseUnit}.
        </p>
        <div className="card">
          <BlockEditor
            label="Insulin sensitivity factor"
            unit={`${form.glucoseUnit} per unit`}
            blocks={form.isfBlocks}
            onChange={(blocks) => set('isfBlocks', blocks)}
          />
        </div>
        {errors.isfBlocks ? <p className="field__error">{errors.isfBlocks}</p> : null}
      </section>

      <section className="section">
        <h2 className="section__title">Targets and limits</h2>
        <div className="card">
          <NumberField
            label="Target glucose"
            hint="What a correction would aim for."
            unit={form.glucoseUnit}
            value={form.targetGlucose}
            onChange={(value) => set('targetGlucose', value)}
            error={errors.targetGlucose}
          />
          <NumberField
            label="Correction floor"
            hint="At or below this reading, no correction is ever suggested. Blocked, not warned."
            unit={form.glucoseUnit}
            value={form.correctionFloor}
            onChange={(value) => set('correctionFloor', value)}
            error={errors.correctionFloor}
          />
          <NumberField
            label="Maximum bolus"
            hint="A hard ceiling. Any suggestion above this is blocked, and the app tells you why rather than offering a smaller number."
            unit="units"
            value={form.maxBolus}
            onChange={(value) => set('maxBolus', value)}
            error={errors.maxBolus}
          />
          <NumberField
            label="IOB warning threshold"
            hint="Above this much insulin still active, the app shows a prominent warning before any suggestion."
            unit="units"
            value={form.iobWarnThreshold}
            onChange={(value) => set('iobWarnThreshold', value)}
            error={errors.iobWarnThreshold}
          />
        </div>
      </section>

      <section className="section">
        <h2 className="section__title">Insulin</h2>
        <div className="card">
          <NumberField
            label="Duration of action"
            hint="For your insulin, in minutes. Taken from its documentation or your diabetes team — the app has no default for this."
            unit="minutes"
            value={form.diaMinutes}
            onChange={(value) => set('diaMinutes', value)}
            error={errors.diaMinutes}
          />
          <NumberField
            label="Dose rounding step"
            hint="The smallest increment your pen or pump delivers."
            unit="units"
            value={form.roundingStep}
            onChange={(value) => set('roundingStep', value)}
            error={errors.roundingStep}
          />
        </div>
      </section>

      <section className="section">
        <h2 className="section__title">Units and display</h2>
        <div className="card">
          <SelectField
            label="Glucose units"
            value={form.glucoseUnit}
            onChange={(value) => set('glucoseUnit', value)}
            options={[
              { value: 'mmol/L', label: 'mmol/L' },
              { value: 'mg/dL', label: 'mg/dL' },
            ]}
          />
          <SelectField
            label="Time zone"
            hint="Times are stored in UTC and shown in this zone, so your history stays put when you travel."
            value={form.timeZone}
            onChange={(value) => set('timeZone', value)}
            options={[
              { value: 'Europe/London', label: 'Europe/London (UK)' },
              { value: 'UTC', label: 'UTC' },
            ]}
          />
        </div>
      </section>

      {status ? (
        <Banner tone={status.tone}>
          <p style={{ margin: 0 }}>{status.text}</p>
        </Banner>
      ) : null}

      <button type="submit" className="btn btn--primary btn--block">
        Save settings
      </button>
    </form>
  );
}
