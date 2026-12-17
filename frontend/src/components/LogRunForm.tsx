import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '../lib/api';import {
  logRunSchema,
  durationToSeconds,
  formatPace,
  type LogRunFormValues,
} from '../lib/runSchema';

type RunType = 'easy' | 'tempo' | 'long' | 'race';

interface GeoJSONLineString {
  type: 'LineString';
  coordinates: [number, number][];
}

interface GpxData {
  gpxFileUrl: string;
  coordinatesCount: number;
  elevationGainM: number;
  distanceKm: number;
  routeGeoJSON: GeoJSONLineString;
}

interface SavedRun {
  _id: string;
  title: string;
  date: string;
  distanceKm: number;
  durationSec: number;
  pace: number;
  paceFormatted: string | null;
  type: RunType;
  elevationGainM?: number;
  coordinatesCount?: number;
}

const TYPE_META: Record<RunType, { label: string; badge: string }> = {
  easy:  { label: 'Easy',  badge: 'bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/30' },
  tempo: { label: 'Tempo', badge: 'bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/30' },
  long:  { label: 'Long',  badge: 'bg-violet-500/15 text-violet-700 ring-1 ring-violet-500/30' },
  race:  { label: 'Race',  badge: 'bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30' },
};

export default function LogRunForm() {  const today = new Date().toISOString().slice(0, 10);
  const [savedRun, setSavedRun] = useState<SavedRun | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [gpxData, setGpxData] = useState<GpxData | null>(null);
  const [gpxFileName, setGpxFileName] = useState<string | null>(null);
  const [gpxLoading, setGpxLoading] = useState(false);
  const [gpxError, setGpxError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LogRunFormValues>({
    resolver: zodResolver(logRunSchema),
    defaultValues: { type: 'easy', date: today },
  });

  // Live pace preview while the user types
  const watchedDistance = watch('distanceKm');
  const watchedDuration = watch('duration');
  const liveKm = parseFloat(watchedDistance);
  const liveDurSec = /^\d{1,3}:[0-5]\d$/.test(watchedDuration ?? '')
    ? durationToSeconds(watchedDuration)
    : null;
  const livePace =
    liveDurSec !== null && liveKm > 0 ? formatPace(liveDurSec / liveKm) : null;

  async function handleGpxUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    // Reset the input so the same file can be selected again after a failure.
    e.target.value = '';
    setGpxError(null);
    setGpxData(null);
    setGpxFileName(file.name);
    setGpxLoading(true);

    try {
      // Parse first so invalid files are not uploaded to S3.
      const gpxText = await file.text();
      const { data: parsed } = await api.post<Omit<GpxData, 'gpxFileUrl'>>('/upload/gpx/parse', gpxText, {
        headers: { 'Content-Type': 'application/gpx+xml' },
      });

      const { data: { uploadUrl, fileUrl } } = await api.post<{ uploadUrl: string; fileUrl: string }>('/upload/gpx');
      const response = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/gpx+xml' },
        body: file,
      });
      if (!response.ok) {
        setGpxError(`GPX upload failed (HTTP ${response.status}). Please try again.`);
        return;
      }

      setGpxData({ ...parsed, gpxFileUrl: fileUrl });
    } catch {
      setGpxError('Failed to upload or parse GPX file. Please try again.');
    } finally {
      setGpxLoading(false);
    }
  }

  async function onSubmit(values: LogRunFormValues) {
    if (gpxLoading || gpxError) return;
    setApiError(null);
    setSavedRun(null);
    try {      const durationSec = durationToSeconds(values.duration);
      const { data } = await api.post<SavedRun>('/runs', {
        title: values.title,
        date: values.date,
        distanceKm: parseFloat(values.distanceKm),
        durationSec,
        type: values.type,
        ...(gpxData && {
          gpxFileUrl: gpxData.gpxFileUrl,
          coordinatesCount: gpxData.coordinatesCount,
          elevationGainM: gpxData.elevationGainM,
          routeGeoJSON: gpxData.routeGeoJSON,
        }),
      });
      setSavedRun(data);
      reset({ type: 'easy', date: today, title: '', distanceKm: '', duration: '' });
      setGpxData(null);
      setGpxFileName(null);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'Something went wrong. Please try again.';
      setApiError(msg);
    }
  }

  return (
    <div className="w-full">
      {/* ── Form ── */}
      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"
      >
        <h2 className="mb-6 text-xl font-semibold tracking-tight text-gray-900">
          Log a run
        </h2>
        <div className="flex flex-col gap-5">
          {/* Title */}
          <Field label="Title" error={errors.title?.message}>
            <input
              {...register('title')}
              type="text"
              placeholder="e.g. Morning tempo"
              className={input(!!errors.title)}
            />
          </Field>

          {/* Date */}
          <Field label="Date" error={errors.date?.message}>
            <input
              {...register('date')}
              type="date"
              className={input(!!errors.date)}
            />
          </Field>

          {/* Distance + Duration */}
          <div className="grid grid-cols-2 gap-4">
            <Field label="Distance (km)" error={errors.distanceKm?.message}>
              <input
                {...register('distanceKm')}
                type="number"
                min="0"
                step="0.01"
                placeholder="10.5"
                className={input(!!errors.distanceKm)}
              />
            </Field>

            <Field label="Duration (mm:ss)" error={errors.duration?.message}>
              <input
                {...register('duration')}
                type="text"
                placeholder="42:30"
                className={input(!!errors.duration)}
              />
            </Field>
          </div>

          {/* Live pace preview */}
          {livePace && (
            <p className="text-sm text-gray-500">
              Estimated pace:{' '}
              <span className="font-semibold text-orange-600">{livePace} /km</span>
            </p>
          )}
          {/* Type */}
          <Field label="Run type" error={errors.type?.message}>
            <select
              {...register('type')}
              className={input(!!errors.type) + ' cursor-pointer'}
            >
              {(Object.keys(TYPE_META) as RunType[]).map((t) => (
                <option key={t} value={t}>
                  {TYPE_META[t].label}
                </option>
              ))}
            </select>
          </Field>

          {/* GPX Upload */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="gpx-upload" className="text-xs font-medium uppercase tracking-wider text-gray-600">
              GPX File <span className="normal-case text-gray-400">(optional)</span>
            </label>
            <label className={[
              'flex items-center gap-3 cursor-pointer rounded-xl border px-3.5 py-2.5 text-sm transition',
              gpxError
                ? 'border-red-500/50 bg-gray-50 text-red-600'
                : gpxData
                ? 'border-green-500/40 bg-green-500/5 text-green-700'
                : 'border-gray-200 bg-gray-50 text-gray-500 hover:border-orange-500/50',
            ].join(' ')}>
              <input
                id="gpx-upload"
                type="file"
                accept=".gpx,application/gpx+xml"
                className="sr-only"
                onChange={handleGpxUpload}
                disabled={gpxLoading || isSubmitting}
              />
              {gpxLoading ? (
                <span className="animate-pulse">Uploading & parsing…</span>              ) : gpxData ? (
                <span>
                  ✓ {gpxFileName} — {gpxData.coordinatesCount} pts · +{Math.round(gpxData.elevationGainM)} m gain
                </span>
              ) : (
                <span>{gpxFileName ? `${gpxFileName} — upload failed` : 'Choose .gpx file…'}</span>
              )}
            </label>
            {gpxError && <p role="alert" className="text-xs text-red-600">{gpxError}</p>}
            {gpxFileName && !gpxLoading && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setGpxData(null);
                  setGpxFileName(null);
                  setGpxError(null);
                }}
                className="self-start text-sm font-medium text-gray-500 hover:text-red-600"
              >
                Remove GPX attachment
              </button>
            )}
          </div>
        </div>

        {apiError && (
          <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-2.5 text-sm text-red-600 ring-1 ring-red-500/20">
            {apiError}
          </p>
        )}

        <button
          type="submit"
          disabled={isSubmitting || gpxLoading || !!gpxError}
          className="mt-6 w-full rounded-xl bg-orange-500 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-400 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSubmitting ? 'Saving…' : 'Save run'}        </button>
      </form>

      {/* ── Result card ── */}
      {savedRun && (
        <div className="mt-4 animate-slide-up rounded-2xl border border-orange-500/20 bg-orange-500/5 p-6 ring-1 ring-orange-500/10">
          <p role="status" className="mb-3 text-sm font-medium text-green-700">Run saved successfully.</p>
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold text-gray-900">{savedRun.title}</h3>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${TYPE_META[savedRun.type].badge}`}>
              {TYPE_META[savedRun.type].label}
            </span>          </div>

          <dl className="grid grid-cols-3 gap-4 text-center">
            <Stat label="Distance" value={`${savedRun.distanceKm} km`} />
            <Stat
              label="Pace"
              value={savedRun.paceFormatted ?? formatPace(savedRun.pace)}
              unit="/km"
              highlight
            />
            <Stat label="Duration" value={formatPace(savedRun.durationSec)} />
          </dl>

          <p className="mt-4 text-center text-xs text-gray-600">
            {new Date(savedRun.date).toLocaleDateString(undefined, {
              weekday: 'long',
              year: 'numeric',              month: 'long',
              day: 'numeric',
            })}
          </p>
          <Link to={`/runs/${savedRun._id}`} className="mt-4 block text-center text-sm font-semibold text-orange-600 hover:text-orange-700">
            View activity
          </Link>
        </div>
      )}
    </div>  );
}

// ── Helpers ───────────────────────────────────────────────────────────────

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium uppercase tracking-wider text-gray-600">{label}</span>
        {children}
      </label>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
function Stat({
  label,
  value,
  unit,
  highlight,
}: {
  label: string;
  value: string;
  unit?: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-gray-600">{label}</span>
      <span className={`text-xl font-semibold tabular-nums ${highlight ? 'text-orange-600' : 'text-gray-900'}`}>
        {value}
        {unit && <span className="ml-0.5 text-sm text-gray-500">{unit}</span>}
      </span>
    </div>
  );}

function input(hasError: boolean) {
  return [
    'w-full rounded-xl border bg-gray-50 px-3.5 py-2.5 text-sm text-gray-900',
    'placeholder:text-gray-400 outline-none transition',
    'focus:ring-2',
    hasError
      ? 'border-red-500/50 focus:ring-red-500/20'
      : 'border-gray-300 focus:border-orange-500/50 focus:ring-orange-500/20',
  ].join(' ');
}