// Copy to the root of the offline verification tree only.
globalThis[Symbol.for('musubu.review.city')] = await import('./.github/review/nonsan/nonsan-clocks.js?v=tf1');
globalThis[Symbol.for('musubu.review.checkpoints')] = (await import('./.github/review/nonsan/nonsan-checkpoints.js')).checkpointPlan;
