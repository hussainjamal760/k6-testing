import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

// Custom metrics
const errorRate = new Rate('errors');
const apiLatency = new Trend('api_latency');

// Stress test configuration - push the system to its limits
export const options = {
  stages: [
    { duration: '1m', target: 50 },    // Warm up to 50 users
    { duration: '2m', target: 100 },   // Ramp up to 100 users
    { duration: '2m', target: 200 },   // Push to 200 users
    { duration: '2m', target: 300 },   // Stress test at 300 users
    { duration: '2m', target: 400 },   // Maximum stress at 400 users
    { duration: '3m', target: 0 },     // Ramp down
  ],
  
  thresholds: {
    'http_req_duration': ['p(95)<5000'], // More lenient for stress test
    'errors': ['rate<0.10'],              // Allow up to 10% errors
    'http_req_failed': ['rate<0.15'],     // Allow up to 15% failures
  },
};

const BASE_URL = 'https://comsoccomsats.vercel.app';

export default function () {
  const endpoints = ['/societies', '/events'];
  const endpoint = endpoints[Math.floor(Math.random() * endpoints.length)];
  
  const response = http.get(`${BASE_URL}${endpoint}`, {
    timeout: '15s',
  });
  
  const success = check(response, {
    'status is 200': (r) => r.status === 200,
    'response has body': (r) => r.body && r.body.length > 0,
  });
  
  if (!success) {
    errorRate.add(1);
  }
  
  if (response.timings && response.timings.duration) {
    apiLatency.add(response.timings.duration);
  }
  
  sleep(0.5); // Shorter sleep for stress test
}

export function setup() {
  console.log('🔥 Starting k6 STRESS Test');
  console.log(`📍 Target: ${BASE_URL}`);
  console.log('⚠️  This test will push the system to its limits!');
  console.log('📊 Max concurrent users: 400');
  console.log('');
}
