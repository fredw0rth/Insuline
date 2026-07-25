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
import { Banner, CollapsedSection, Help, NumberField, SelectField } from './components.js';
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

  const field = (key) => CLINICAL_FIELDS.find((f) => f.key === key);

  return (
    <form onSubmit={onSubmit}>
      <section className="section">
        <h2 className="section__title">Display</h2>
        <p className="section__intro">
          These are the only settings the diary uses, and both already have a sensible default.
          Nothing here is stored anywhere but this phone.
        </p>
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

      {/*
        Everything below belongs to the dose calculator, which is not built. It is
        folded away rather than deleted so the data model and validation stay
        exercised — but nothing prompts for it, and leaving it entirely blank is the
        expected state, not an unfinished task.
      */}
      <section className="section">
        <h2 className="section__title">Dose calculator</h2>
        <CollapsedSection
          title="Numbers for the dose calculator"
          note="Not built yet — you can leave all of this blank."
        >
          <Banner tone="info" title="You do not need to fill any of this in">
            <p style={{ margin: '0 0 6px' }}>
              These eight numbers are only used by the dose calculator, which does not exist
              yet. The diary works completely without them.
            </p>
            <p style={{ margin: 0 }}>
              When the time comes, they are worth going through with your diabetes team rather
              than working out here. The app will never suggest a value for any of them.
            </p>
          </Banner>

          <h3 className="section__title" style={{ marginTop: 18 }}>
            Insulin-to-carb ratio
          </h3>
          <Help>
            <p>{field('icrBlocks').plain}</p>
            <p className="help__source">{field('icrBlocks').whereFrom}</p>
            <p className="help__source">
              Add more than one block only if yours changes at different times of day.
            </p>
          </Help>
          <div className="card">
            <BlockEditor
              label="Insulin-to-carb ratio"
              unit="g per unit"
              blocks={form.icrBlocks}
              onChange={(blocks) => set('icrBlocks', blocks)}
            />
          </div>
          {errors.icrBlocks ? <p className="field__error">{errors.icrBlocks}</p> : null}

          <h3 className="section__title" style={{ marginTop: 18 }}>
            Insulin sensitivity factor
          </h3>
          <Help>
            <p>{field('isfBlocks').plain}</p>
            <p className="help__source">{field('isfBlocks').whereFrom}</p>
          </Help>
          <div className="card">
            <BlockEditor
              label="Insulin sensitivity factor"
              unit={`${form.glucoseUnit} per unit`}
              blocks={form.isfBlocks}
              onChange={(blocks) => set('isfBlocks', blocks)}
            />
          </div>
          {errors.isfBlocks ? <p className="field__error">{errors.isfBlocks}</p> : null}

          <h3 className="section__title" style={{ marginTop: 18 }}>
            Targets and limits
          </h3>
          <div className="card">
            {['targetGlucose', 'correctionFloor'].map((key) => (
              <div key={key}>
                <NumberField
                  label={field(key).label}
                  unit={form.glucoseUnit}
                  value={form[key]}
                  onChange={(value) => set(key, value)}
                  error={errors[key]}
                />
                <Help>
                  <p>{field(key).plain}</p>
                  <p className="help__source">{field(key).whereFrom}</p>
                </Help>
              </div>
            ))}
            {['maxBolus', 'iobWarnThreshold', 'roundingStep'].map((key) => (
              <div key={key}>
                <NumberField
                  label={field(key).label}
                  unit="units"
                  value={form[key]}
                  onChange={(value) => set(key, value)}
                  error={errors[key]}
                />
                <Help>
                  <p>{field(key).plain}</p>
                  <p className="help__source">{field(key).whereFrom}</p>
                </Help>
              </div>
            ))}
            <NumberField
              label={field('diaMinutes').label}
              unit="minutes"
              value={form.diaMinutes}
              onChange={(value) => set('diaMinutes', value)}
              error={errors.diaMinutes}
            />
            <Help>
              <p>{field('diaMinutes').plain}</p>
              <p className="help__source">{field('diaMinutes').whereFrom}</p>
            </Help>
          </div>

          {readiness.complete ? (
            <Banner tone="ok" title="All eight entered">
              <p style={{ margin: 0 }}>
                Saved. The dose calculator still is not built — when it is, it will show the
                full working behind every figure.
              </p>
            </Banner>
          ) : null}
        </CollapsedSection>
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
