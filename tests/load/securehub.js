// k6 load and stress test for the SecureHub API, through the nginx web
// container (same path a browser takes: web → /api proxy → platform API).
// Profile is chosen with -e PROFILE=load|stress.
// Local stack: signs in with E2E_EMAIL/E2E_PASSWORD and reads the demo project.
// Deployed environment (Cognito): pass -e SESSION_COOKIE (a signed-in browser
// session) and -e PROJECT (a project the account belongs to).
import http from "k6/http";
import { check, group } from "k6";
import { Trend } from "k6/metrics";

const BASE = __ENV.BASE_URL || "http://web";
const PROJECT = __ENV.PROJECT || "00000000-0000-0000-0000-000000000001";
const PROFILE = __ENV.PROFILE || "load";

const readLatency = new Trend("securehub_read_ms", true);

const profiles = {
  // Steady state for a small team using the console at once.
  load: {
    scenarios: {
      load: {
        executor: "ramping-vus",
        startVUs: 0,
        stages: [
          { duration: "1m", target: 50 },
          { duration: "3m", target: 50 },
          { duration: "30s", target: 0 },
        ],
        gracefulRampDown: "10s",
      },
    },
    thresholds: {
      http_req_failed: ["rate<0.01"],
      "http_req_duration{kind:api}": ["p(95)<500", "p(99)<1500"],
    },
  },
  // Step the load up until the service degrades, to find the breaking point.
  stress: {
    scenarios: {
      stress: {
        executor: "ramping-vus",
        startVUs: 0,
        stages: [
          { duration: "1m", target: 50 },
          { duration: "1m", target: 100 },
          { duration: "1m", target: 200 },
          { duration: "1m", target: 300 },
          { duration: "1m", target: 300 },
          { duration: "30s", target: 0 },
        ],
        gracefulRampDown: "10s",
      },
    },
    // Recorded, not enforced: the stress run is meant to go past the limits.
    thresholds: {
      http_req_failed: [{ threshold: "rate<0.05", abortOnFail: false }],
      "http_req_duration{kind:api}": [{ threshold: "p(95)<2000", abortOnFail: false }],
    },
  },
};

export const options = { ...profiles[PROFILE], summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"] };

export function setup() {
  if (__ENV.SESSION_COOKIE) return { headers: { Cookie: __ENV.SESSION_COOKIE } };
  const res = http.post(`${BASE}/api/v1/auth/login`,
    JSON.stringify({ email: __ENV.E2E_EMAIL, password: __ENV.E2E_PASSWORD }),
    { headers: { "Content-Type": "application/json", "X-SecureHub-CLI": "1" } });
  check(res, { "login 200": (r) => r.status === 200 });
  return { headers: { "X-Demo-User": res.json("token") } };
}

// Weighted mix of what the console reads most: findings, dashboard, scans.
const reads = [
  [30, (h) => http.get(`${BASE}/api/v1/projects/${PROJECT}/findings`, { headers: h, tags: { kind: "api", name: "findings" } })],
  [20, (h) => http.get(`${BASE}/api/v1/projects/${PROJECT}/dashboard`, { headers: h, tags: { kind: "api", name: "dashboard" } })],
  [15, (h) => http.get(`${BASE}/api/v1/projects/${PROJECT}/scans`, { headers: h, tags: { kind: "api", name: "scans" } })],
  [10, (h) => http.get(`${BASE}/api/v1/projects`, { headers: h, tags: { kind: "api", name: "projects" } })],
  [10, (h) => http.get(`${BASE}/api/v1/projects/${PROJECT}/notifications`, { headers: h, tags: { kind: "api", name: "notifications" } })],
  [10, (h) => http.get(`${BASE}/api/v1/auth/me`, { headers: h, tags: { kind: "api", name: "me" } })],
  [5, () => http.get(`${BASE}/`, { tags: { kind: "web", name: "app-shell" } })],
];
const total = reads.reduce((s, [w]) => s + w, 0);

export default function (data) {
  const headers = data.headers;
  let pick = Math.random() * total;
  for (const [weight, call] of reads) {
    pick -= weight;
    if (pick <= 0) {
      group("console reads", () => {
        const res = call(headers);
        check(res, { "status 200": (r) => r.status === 200 });
        readLatency.add(res.timings.duration);
      });
      break;
    }
  }
}
