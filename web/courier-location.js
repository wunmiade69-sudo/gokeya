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
  };
}
