// نقطة دخول الـ Worker. المنطق كله في seo.mjs (ملف الدخول لا يصدّر إلا المعالج).
import { handle } from './seo.mjs';

export default {
  fetch(request, env) {
    return handle(request, env);
  },
};
