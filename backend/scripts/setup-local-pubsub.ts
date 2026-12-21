/**
 * Tạo topic + push subscription trên Pub/Sub emulator theo ma trận SUBSCRIPTIONS,
 * đẩy tới http://127.0.0.1:<port>/internal/events (đổi host bằng PUSH_HOST) của từng service (INTERNAL_AUTH_DISABLED=true ở local).
 * Chạy sau khi `firebase emulators:start` đã lên: pnpm dev:pubsub
 */
import { PubSub } from '@google-cloud/pubsub';
import { SERVICE_NAMES, SUBSCRIPTIONS, TOPICS } from '@gombill/contracts';
import { LOCAL_PORTS } from './ports.js';

process.env.PUBSUB_EMULATOR_HOST ??= '127.0.0.1:8085';
const pubsub = new PubSub({ projectId: process.env.GOOGLE_CLOUD_PROJECT ?? 'demo-gombill' });

for (const name of Object.values(TOPICS)) {
  const [exists] = await pubsub.topic(name).exists();
  if (!exists) await pubsub.createTopic(name);
  console.log(`topic ${name}`);
}

for (const consumer of SERVICE_NAMES) {
  for (const topic of SUBSCRIPTIONS[consumer]) {
    const subName = `${consumer}-from-${topic.split('.')[0]}`;
    const sub = pubsub.subscription(subName);
    const [exists] = await sub.exists();
    if (exists) await sub.delete();
    await pubsub.topic(topic).createSubscription(subName, {
      enableMessageOrdering: true,
      pushConfig: { pushEndpoint: `http://${process.env.PUSH_HOST ?? '127.0.0.1'}:${LOCAL_PORTS[consumer]}/internal/events` },
    });
    console.log(`subscription ${subName}: ${topic} → ${consumer}-service:${LOCAL_PORTS[consumer]}`);
  }
}
