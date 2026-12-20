export const tabs = [
  {key:'profile', label:'My profile', icon:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0'},
  {key:'history', label:'My attempts', icon:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l3 2'},
  {key:'stats', label:'Performance', icon:'M3 20h18M6 16v-5m6 5V4m6 12V8'}
] as const;
export type Section = typeof tabs[number]['key'];
export function dashboardSection(hash:string) {
  return tabs.find(item => hash === '#dashboard/'+item.key)?.key;
}
