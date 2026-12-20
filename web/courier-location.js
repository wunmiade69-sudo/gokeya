import { validCourierPoint } from './courier-tracking.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Foreground-only GPS lifecycle. No coordinates or credentials are persisted. */
export function createCourierLocation({ geolocation, setConsent, record, isSecure, isHidden,
  now = Date.now, onChange = () => {} } = {}) {
  let destroyed = false, epoch = 0, assignmentId = '', watchId = null, pingBusy = false, lastPing = 0;
  let message = 'Location sharing is off.', error = '';
  let serial = Promise.resolve();
  const pending = new Set();
  const snapshot = () => ({ assignmentId, pendingRevocations: [...pending], message, error });
  const notify = () => onChange(snapshot());
  const enqueue = (task) => { const result = serial.then(task); serial = result.catch(() => {}); return result; };
  const confirmed = (value) => {
    if (value === false || value === null || value === undefined) throw new Error('The server did not confirm the location change.');
    return value;
  };
  function clearWatch() {
    if (watchId !== null) geolocation?.clearWatch(watchId);
    watchId = null; assignmentId = ''; lastPing = 0;
  }
  async function stop({ assignmentIds = [], exiting = false } = {}) {
    ++epoch;
    if (assignmentId) pending.add(assignmentId);
    assignmentIds.filter((id) => UUID.test(id)).forEach((id) => pending.add(id));
    clearWatch();
    message = 'GPS capture has stopped on this device.';
    notify();
    const ids = [...pending];
<<<<<<< HEAD
    const failures = [];
    for (const id of ids) {
      try {
        await enqueue(async () => confirmed(await setConsent(id, false, { keepalive: exiting })));
        pending.delete(id);
      } catch (_) { failures.push(id); }
    }
    if (failures.length) {
      error = 'GPS capture has stopped on this device, but the server could not confirm revocation. Retry stopping below. The last captured location is hidden when it becomes two minutes old.';
      message = 'GPS is off on this device; server revocation is pending.';
    } else { error = ''; message = 'Location sharing is off.'; }
    notify();
    return failures.length === 0;
  }
  async function start(id) {
    if (destroyed) return;
    if (!UUID.test(id)) throw new Error('Choose a valid active delivery.');
    if (!geolocation || !isSecure()) throw new Error('Location sharing requires HTTPS (or localhost) and browser location support.');
    if (!(await stop())) throw new Error(error);
    if (destroyed || isHidden()) return;
    const generation = ++epoch;
    const current = () => !destroyed && epoch === generation && !isHidden();
    message = 'Waiting for your browser’s location permission…'; error = ''; notify();
    const readPosition = () => new Promise((resolve, reject) => geolocation.getCurrentPosition(resolve,
      () => reject(new Error('Location was unavailable or permission was denied. Check browser permissions before restarting.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }));
    // Obtain browser permission before enabling server sharing. This reading
    // must never be uploaded: a slow consent request can make it pre-consent.
    await readPosition();
    if (!current()) return;
    // Remember the target BEFORE the request: a close/navigation during consent
    // enable must enqueue a revoke after that request, not leave consent active.
    pending.add(id);
    try {
      const enabled = await enqueue(async () => {
        if (!current()) return false;
        confirmed(await setConsent(id, true, { keepalive: true }));
        return true;
      });
      if (!enabled || !current()) { await stop({ assignmentIds: [id], exiting: destroyed }); return; }
    } catch (err) {
      await stop({ assignmentIds: [id], exiting: destroyed });
      throw new Error(`${err.message} Location sharing was not started.`);
    }
    assignmentId = id; pending.delete(id);
    message = 'Location sharing is active. Waiting for the GPS upload…'; notify();
    const capture = async (position) => {
      if (!current() || assignmentId !== id || pingBusy || (lastPing && now() - lastPing < 10000)) return;
      const point = { latitude: position?.coords?.latitude, longitude: position?.coords?.longitude };
      const age = now() - Number(position?.timestamp);
      const accuracy = position?.coords?.accuracy;
      if (!validCourierPoint(point) || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 5000
        || !Number.isFinite(age) || age < -30000 || age > 120000) {
        message = 'Waiting for a fresh, sufficiently accurate GPS reading.'; notify(); return;
      }
      pingBusy = true;
      try {
        confirmed(await record(id, { ...point, accuracy, captured_at: new Date(position.timestamp).toISOString() }));
        if (current() && assignmentId === id) { lastPing = now(); message = `Location sharing active · last upload ${new Date(lastPing).toLocaleTimeString('en-NG')}.`; }
      } catch (err) {
        if (current() && assignmentId === id) {
          await stop({ assignmentIds: [id] });
          error = `${err.message} GPS capture has stopped. ${pending.size ? 'Retry server revocation below.' : 'Explicitly restart sharing when ready.'}`;
        }
      } finally { pingBusy = false; notify(); }
    };
    try {
      const initial = await readPosition();
      if (!current() || assignmentId !== id) return;
      await capture(initial);
    } catch (err) { await stop({ assignmentIds: [id], exiting: destroyed }); throw err; }
    if (!current() || assignmentId !== id) return;
    try {
      watchId = geolocation.watchPosition(capture, async () => {
        if (!current() || assignmentId !== id) return;
        await stop({ assignmentIds: [id] });
        error = `GPS permission was denied or a location fix failed. Capture has stopped. ${pending.size ? 'Retry server revocation below.' : 'Check your settings and explicitly restart sharing.'}`;
        notify();
      }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    } catch (err) { await stop({ assignmentIds: [id] }); throw err; }
  }
  return {
    start, stop, snapshot,
    destroy() { destroyed = true; return stop({ exiting: true }); },
=======
    pending.clear();
    for (const id of ids) {
      if (record) record(id, { active: false, revoked: true, timestamp: (now || Date.now)() });
    }
    notify();
  }
  async function startCapture({ assignmentId: aid, geolocation: geo, consent: given } = {}) {
    if (destroyed) return;
    if (!geo || !geo.watchPosition) {
      message = 'Geolocation is not available in this browser.';
      notify();
      return;
    }
    if (watchId !== null) {
      message = 'Location sharing is already active.';
      notify();
      return;
    }
    if (!given) {
      message = 'Location sharing requires your consent.';
      notify();
      return;
    }
    assignmentId = aid;
    message = 'Requesting location permission...';
    notify();
    watchId = geo.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const point = { latitude, longitude, accuracy, timestamp: pos.timestamp };
        if (!validCourierPoint(point)) {
          message = 'Location accuracy is too low.';
          notify();
          return;
        }
        lastPing = (now || Date.now)();
        enqueue(() => record(assignmentId, point).then((ok) => {
          if (!ok) {
            message = 'Location update was not confirmed by the server.';
            notify();
          }
        }).catch((err) => {
          message = 'Location update failed: ' + (err?.message || String(err));
          notify();
        }));
      },
      (err) => {
        message = 'Location access was denied or failed.';
        notify();
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    );
  }
  return {
    startCapture,
    stop,
    clearWatch,
    snapshot,
    isCapturing: () => watchId !== null,
    assignmentId: () => assignmentId,
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  };
}
