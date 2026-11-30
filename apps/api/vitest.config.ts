import { defineConfig } from 'vitest/config';

// DB 테스트 파일들이 같은 예시 데이터(dev-fixtures.sql)를 다시 넣으며 쓰므로, 파일은 하나씩 돌린다
export default defineConfig({ test: { fileParallelism: false } });
