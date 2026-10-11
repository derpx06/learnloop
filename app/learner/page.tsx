/**
 * `/learner` — the signed-in student's own learning picture: level and what
 * it rests on, concept progress, misunderstandings with the answers behind
 * them. Signed-out visitors are redirected to /login by the middleware.
 */
import { LearnerDashboard } from '@/components/learner/learner-dashboard';

export const dynamic = 'force-dynamic';

export default function LearnerPage() {
  return <LearnerDashboard />;
}
