try { require.cache[require.resolve('server-only')] = { id: 'server-only', filename: 'server-only', loaded: true, exports: {} }; } catch { /* Next resolves this marker at build time. */ }
