import type { ComponentProps } from 'react';
import { CarIcon } from '@phosphor-icons/react';
import { CountInput } from '../../../components/inputs/CountInput';

/**
 * Travel time of an event or a routine, the same field everywhere: minutes, by 5, a day at most (`CountInput`: what is
 * typed stays as typed, an empty field 0 once left).
 * @param {Omit<ComponentProps<typeof CountInput>, 'min' | 'max'> & { way: 'before' | 'after' }} props Way (« Trajet aller » or « retour ») and field props.
 * @returns {JSX.Element} Field.
 */
export function TravelField({ way, ...props }: Omit<ComponentProps<typeof CountInput>, 'min' | 'max'> & { way: 'before' | 'after' }) {
  return <CountInput label={way === 'before' ? 'Trajet aller' : 'Trajet retour'} leftSection={<CarIcon aria-hidden />} suffix=" min" min={0} max={24 * 60} step={5} {...props} />;
}
