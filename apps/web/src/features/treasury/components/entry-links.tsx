import { signedColor } from '../../../components/money/signed-text';
import { Badge, Input, Select, Tooltip, type BadgeProps, type SelectProps } from '@mantine/core';
import { LinkIcon } from '@phosphor-icons/react';
import { useState, type ReactNode } from 'react';
import { useLinkCandidates } from '../hooks/use-link-candidates';
import { describeLink, linkKey, type LineLink, type LinkCandidate } from '../lib/lines';
import type { SplitTargetKind } from '@ordo/shared';
import { RemoveButton } from '../../../components/actions/RemoveButton';

interface EntryLinkSelectProps extends Omit<SelectProps, 'data' | 'value' | 'onChange' | 'searchValue' | 'onSearchChange'> {
  /** Entry edited (its own lines are left out, but for a line edited). */
  entryId: string | null;
  /** Line edited: the other lines of its entry are offered. Optional. Default = none. */
  lineId?: string | null;
  /** Links already made. */
  links: readonly Pick<LineLink, 'kind' | 'id'>[];
  /** Lines of other entries may be linked. Optional. Default = true. */
  lines?: boolean;
  /** What the lines of other split entries leave may be linked (« Mouvement › Non réparti »: a line links it). Optional. Default = false. */
  remainders?: boolean;
  /** Options also name the account of their entry. Optional. Default = false. */
  withAccount?: boolean;
  /** Entries as a whole, split ones too, of this kind (the entry others go into the split of). Optional. Default = links. */
  into?: SplitTargetKind | null;
  /** Links the line or entry chosen. */
  onLink: (link: LinkCandidate) => void;
}

/**
 * Search of a line or an entry to link (or of the entry others go into the split of, `into`), by its label (filtered by
 * the server), emptied once one is chosen.
 * @param {EntryLinkSelectProps} props Component props (and those of the select).
 * @returns {JSX.Element} Select.
 */
export function EntryLinkSelect({ entryId, lineId = null, links, lines = true, remainders = false, withAccount = false, into = null, onLink, ...props }: EntryLinkSelectProps) {
  const [search, setSearch] = useState('');
  const candidates = useLinkCandidates(search, { entryId, lineId, links, lines, remainders, into });
  return (
    <Select
      placeholder="Rechercher un mouvement par son libellé…"
      searchable
      leftSection={<LinkIcon aria-hidden />}
      {...props}
      searchValue={search}
      onSearchChange={setSearch}
      // Filtered by the server.
      filter={({ options }) => options}
      nothingFoundMessage={search.trim().length < 2 ? 'Tapez au moins 2 caractères' : 'Aucun mouvement'}
      data={candidates.map((link) => ({ value: linkKey(link), label: withAccount ? `${describeLink(link)} · ${link.accountLabel}` : describeLink(link) }))}
      value={null}
      onChange={(key) => {
        const link = candidates.find((item) => linkKey(item) === key);
        if (!link) return;
        onLink(link);
        setSearch('');
      }}
    />
  );
}

interface LinkBadgeProps {
  link: LineLink;
  /** Unlinks it, from its cross (none: no cross). Optional. */
  onUnlink?: () => void;
  /** Optional. Default = "light". */
  variant?: BadgeProps['variant'];
  /** Optional. Default = the size of the badges. */
  size?: BadgeProps['size'];
  /** Text. Optional. Default = its description (describeLink). */
  children?: ReactNode;
  /** Its description shows in a tooltip (for a shortened text). Optional. Default = false. */
  withTooltip?: boolean;
}

/**
 * Badge of a linked line or entry: red for money out, green for money in, with a cross unlinking it.
 * @param {LinkBadgeProps} props Component props.
 * @returns {JSX.Element} Badge.
 */
export function LinkBadge({ link, onUnlink, variant = 'light', size, children, withTooltip = false }: LinkBadgeProps) {
  const badge = (
    <Badge
      size={size}
      variant={variant}
      color={signedColor(link.amount)}
      leftSection={<LinkIcon aria-hidden />}
      rightSection={onUnlink && <RemoveButton variant="field" size="xs" label="Délier" aria-label={`Délier ${describeLink(link)}`} onClick={onUnlink} />}
    >
      {children ?? describeLink(link)}
    </Badge>
  );
  return withTooltip ? <Tooltip label={describeLink(link)}>{badge}</Tooltip> : badge;
}

interface SplitTargetFieldProps {
  /** Entry chosen; none yet. */
  value: LinkCandidate | null;
  onChange: (target: LinkCandidate | null) => void;
  /** Entries that cannot take the others (those moved). */
  exclude: readonly string[];
  /** Label of the field. */
  label: string;
  /** Entries offered. Optional. Default = actual ones. */
  kind?: SplitTargetKind;
}

/**
 * Choice of the entry others go into the split of (required): the one chosen as a badge, its cross clearing it, else
 * the search of an entry of the kind by its label (`EntryLinkSelect`, `into`: an actual one, or a forecast not
 * repeated too), with its account.
 * @param {SplitTargetFieldProps} props Component props.
 * @returns {JSX.Element} Field.
 */
export function SplitTargetField({ value, onChange, exclude, label, kind = 'actual' }: SplitTargetFieldProps) {
  if (!value) {
    return <EntryLinkSelect label={label} required entryId={null} links={exclude.map((id) => ({ kind: 'entry', id }))} into={kind} withAccount onLink={onChange} />;
  }
  return (
    <Input.Wrapper label={label} required>
      <div>
        <LinkBadge link={value} onUnlink={() => onChange(null)}>
          {describeLink(value)} · {value.accountLabel}
        </LinkBadge>
      </div>
    </Input.Wrapper>
  );
}
