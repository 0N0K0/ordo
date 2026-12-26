import { FileInput } from '@mantine/core';
import { FileCsvIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';

/** Files a CSV field offers: a CSV, or a plain text file holding one. */
const CSV_ACCEPT = '.csv,text/csv,text/plain';

interface CsvFileInputProps {
  label: string;
  /** What to choose (« Choisir le fichier exporté par la banque »). */
  placeholder: string;
  value: File | null;
  onChange: (file: File | null) => void;
  /** Help under the field. Optional. */
  description?: ReactNode;
  /** Error under the field (a file refused). Optional. */
  error?: ReactNode;
  /** Field disabled (a file being read). Optional. Default = false. */
  disabled?: boolean;
}

/**
 * Field choosing a CSV file to import, the same everywhere: a CSV or text file, its icon, clearable.
 * @param {CsvFileInputProps} props Component props.
 * @returns {JSX.Element} Field.
 */
export function CsvFileInput({ label, placeholder, value, onChange, description, error, disabled = false }: CsvFileInputProps) {
  return (
    <FileInput
      label={label}
      placeholder={placeholder}
      description={description}
      error={error}
      accept={CSV_ACCEPT}
      leftSection={<FileCsvIcon aria-hidden />}
      value={value}
      onChange={onChange}
      disabled={disabled}
      clearable
    />
  );
}
