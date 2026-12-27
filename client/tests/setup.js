import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// Admin pages load on demand, which can take over the usual second the first time on a busy computer.
configure({ asyncUtilTimeout: 4000 });

// jsdom has no modal dialog support; only the open state matters in tests.
HTMLDialogElement.prototype.showModal ??= function showModal() {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function close() {
  this.open = false;
};

// jsdom lacks CSS.escape.
globalThis.CSS ??= {};
CSS.escape ??= (value) => value.replace(/[^\w-]/g, '\\$&');
