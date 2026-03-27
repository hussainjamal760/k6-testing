import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

// Custom metrics
const errorRate = new Rate('errors');
const apiLatency = new Trend('api_latency');
const successfulRequests = new Counter('successful_requests');
const failedRequests = new Counter('failed_requests');

// Test configuration
export const options = {
  stages: [
    // Ramp-up: Gradually increase load
    { duration: '30s', target: 10 },   // Ramp up to 10 users over 30s
    { duration: '1m', target: 10 },    // Stay at 10 users for 1 minute
    
    { duration: '30s', target: 50 },   // Ramp up to 50 users over 30s
    { duration: '1m', target: 50 },    // Stay at 50 users for 1 minute
    
    { duration: '30s', target: 100 },  // Ramp up to 100 users over 30s
    { duration: '1m', target: 100 },   // Stay at 100 users for 1 minute
    
    { duration: '30s', target: 0 },    // Ramp down to 0 users
  ],
  
  thresholds: {
    // 95% of requests should complete within 2000ms
    'http_req_duration': ['p(95)<2000'],
    
    // Error rate should be less than 1%
    'errors': ['rate<0.01'],
    
    // 95% of requests should succeed
    'http_req_failed': ['rate<0.05'],
  },
};

const BASE_URL = 'https://comsoccomsats.vercel.app';

// Test scenarios
const endpoints = [
  { name: 'Root', url: '/', weight: 30 },
  { name: 'Societies', url: '/societies', weight: 35 },
  { name: 'Events', url: '/events', weight: 35 },
];

export default function () {
  // Select endpoint based on weight
  const random = Math.random() * 100;
  let cumulativeWeight = 0;
  let selectedEndpoint = endpoints[0];
  
  for (const endpoint of endpoints) {
    cumulativeWeight += endpoint.weight;
    if (random <= cumulativeWeight) {
      selectedEndpoint = endpoint;
      break;
    }
  }
  
  // Make request
  const startTime = Date.now();
  const response = http.get(`${BASE_URL}${selectedEndpoint.url}`, {
    tags: { endpoint: selectedEndpoint.name },
    timeout: '10s',
  });
  const duration = Date.now() - startTime;
  
  // Record metrics
  apiLatency.add(duration, { endpoint: selectedEndpoint.name });
  
  // Check response
  const success = check(response, {
    'status is 200': (r) => r.status === 200,
    'response time < 5000ms': (r) => r.timings.duration < 5000,
    'response has body': (r) => r.body && r.body.length > 0,
  });
  
  if (success) {
    successfulRequests.add(1, { endpoint: selectedEndpoint.name });
  } else {
    failedRequests.add(1, { endpoint: selectedEndpoint.name });
    errorRate.add(1, { endpoint: selectedEndpoint.name });
  }
  
  // Think time: simulate user reading the page
  sleep(Math.random() * 2 + 1); // Random sleep between 1-3 seconds
}

// Setup function - runs once before the test
export function setup() {
  console.log('🚀 Starting k6 Load Test');
  console.log(`📍 Target: ${BASE_URL}`);
  console.log('📊 Test Stages:');
  console.log('   - 10 users for 1.5 minutes');
  console.log('   - 50 users for 1.5 minutes');
  console.log('   - 100 users for 1.5 minutes');
  console.log('');
  
  // Verify API is accessible
  const response = http.get(BASE_URL);
  if (response.status !== 200) {
    throw new Error(`API is not accessible. Status: ${response.status}`);
  }
  console.log('✅ API is accessible\n');
}

// Teardown function - runs once after the test
export function teardown(data) {
  console.log('\n✅ Load test completed!');
  console.log('📊 Check the summary above for detailed metrics');
}

// Handle summary - custom summary output
export function handleSummary(data) {
  const summary = {
    'stdout': textSummary(data),
    'k6-results.json': JSON.stringify(data),
  };
  
  return summary;
}

// Helper function to create text summary
function textSummary(data) {
  const metrics = data.metrics;
  
  let output = '\n' + '='.repeat(60) + '\n';
  output += '📊 K6 LOAD TEST SUMMARY\n';
  output += '='.repeat(60) + '\n\n';
  
  // HTTP metrics
  if (metrics.http_reqs && metrics.http_reqs.values) {
    output += `Total Requests: ${metrics.http_reqs.values.count || 0}\n`;
    output += `Requests/sec: ${(metrics.http_reqs.values.rate || 0).toFixed(2)}\n\n`;
  }
  
  // Duration metrics
  if (metrics.http_req_duration && metrics.http_req_duration.values) {
    const values = metrics.http_req_duration.values;
    output += 'Response Time:\n';
    output += `  Average: ${(values.avg || 0).toFixed(2)}ms\n`;
    output += `  Min: ${(values.min || 0).toFixed(2)}ms\n`;
    output += `  Max: ${(values.max || 0).toFixed(2)}ms\n`;
    output += `  P50: ${(values['p(50)'] || 0).toFixed(2)}ms\n`;
    output += `  P95: ${(values['p(95)'] || 0).toFixed(2)}ms\n`;
    output += `  P99: ${(values['p(99)'] || 0).toFixed(2)}ms\n\n`;
  }
  
  // Success/Failure metrics
  if (metrics.http_req_failed && metrics.http_req_failed.values) {
    const failRate = ((metrics.http_req_failed.values.rate || 0) * 100).toFixed(2);
    output += `Failed Requests: ${failRate}%\n`;
    output += `Success Rate: ${(100 - parseFloat(failRate)).toFixed(2)}%\n\n`;
  }
  
  // Custom metrics
  if (metrics.errors && metrics.errors.values) {
    output += `Error Rate: ${((metrics.errors.values.rate || 0) * 100).toFixed(2)}%\n`;
  }
  
  if (metrics.successful_requests && metrics.successful_requests.values) {
    output += `Successful Requests: ${metrics.successful_requests.values.count || 0}\n`;
  }
  
  if (metrics.failed_requests && metrics.failed_requests.values) {
    output += `Failed Requests: ${metrics.failed_requests.values.count || 0}\n`;
  }
  
  output += '\n' + '='.repeat(60) + '\n';
  
  // Threshold results
  if (data.thresholds) {
    output += '\n🎯 THRESHOLD RESULTS:\n';
    output += '─'.repeat(60) + '\n';
    
    for (const [name, threshold] of Object.entries(data.thresholds)) {
      const passed = threshold.ok ? '✅' : '❌';
      output += `${passed} ${name}\n`;
    }
    output += '─'.repeat(60) + '\n';
  }
  
  return output;
}
