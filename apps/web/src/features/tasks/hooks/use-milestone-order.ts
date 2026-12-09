import { useLocalStorage } from '@mantine/hooks';
import { type MilestoneOrder, readMilestoneOrder } from '../lib/milestone-order';

/**
 * Milestone order chosen by the user, remembered in this browser.
 * @returns {[MilestoneOrder, (order: MilestoneOrder) => void]} Order and its setter.
 */
export function useMilestoneOrder() {
  return useLocalStorage<MilestoneOrder>({ key: 'ordo.milestones.order', defaultValue: 'dueDate', deserialize: (stored) => (stored === undefined ? 'dueDate' : readMilestoneOrder(stored)) });
}
