import { createRouter, createWebHistory } from 'vue-router';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: () => import('./views/EventsList.vue') },
    { path: '/vitals', component: () => import('./views/WebVitals.vue') },
    { path: '/performance', component: () => import('./views/PerformancePage.vue') },
    { path: '/releases', component: () => import('./views/ReleaseHealth.vue') },
    { path: '/sessions', component: () => import('./views/SessionsPage.vue') },
    { path: '/issues', component: () => import('./views/IssuesList.vue') },
    { path: '/issues/:id', component: () => import('./views/IssueDetail.vue'), props: true },
    { path: '/events/:id', component: () => import('./views/EventDetail.vue'), props: true },
    { path: '/settings', component: () => import('./views/SettingsPage.vue') },
  ],
});
