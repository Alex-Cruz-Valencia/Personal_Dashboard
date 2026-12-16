import type { TrainingData } from './health';

export const TRAINING_DAYS_PER_WEEK = 5;
export { OWNER_REST_WEEKDAYS as REST_WEEKDAYS } from './owner-prefs'; // NEXT_PUBLIC_HEALTH_REST_DAYS; none by default.
import { OWNER_REST_WEEKDAYS } from './owner-prefs';
const names=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const patterns=[/\b(?:sunday|sun)\b/i,/\b(?:monday|mon)\b/i,/\b(?:tuesday|tue|tues)\b/i,/\b(?:wednesday|wed|weds)\b/i,/\b(?:thursday|thu|thur|thurs)\b/i,/\b(?:friday|fri)\b/i,/\b(?:saturday|sat)\b/i];
export function workoutSchedule(date:string,routines:TrainingData['routines']) {
  const weekday=new Date(`${date}T12:00:00Z`).getUTCDay();
  const restDay=OWNER_REST_WEEKDAYS.includes(weekday);
  return {weekday:names[weekday],restDay,known:routines!==null,routines:restDay?[]:(routines??[]).filter(r=>patterns[weekday]?.test(r.name))};
}
