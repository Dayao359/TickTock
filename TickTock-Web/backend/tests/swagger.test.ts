import { swaggerSpec } from '../src/swagger';

test('OpenAPI keeps all documented route operations, including methods sharing a path', () => {
  expect(swaggerSpec.servers).toEqual([{ url: '/api/v1' }]);
  const operations = Object.values(swaggerSpec.paths).flatMap(Object.values);
  expect(operations.length).toBeGreaterThanOrEqual(63);
  expect(swaggerSpec.paths['/tasks']).toMatchObject({
    get: { responses: { 200: expect.any(Object) } },
    post: { requestBody: { required: true } },
  });
  expect(swaggerSpec.paths['/admin/auth/login'].post).toHaveProperty('responses');
});
