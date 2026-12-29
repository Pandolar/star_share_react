import React from 'react';
import { Button, DatePicker } from '@heroui/react';
import { CalendarDate, CalendarDateTime, parseDateTime } from '@internationalized/date';
import dayjs from 'dayjs';

type PickerCommonProps = {
  label?: React.ReactNode;
  'aria-label'?: string;
  value?: string | null;
  onValueChange: (value: string) => void;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  isDisabled?: boolean;
  isReadOnly?: boolean;
  isRequired?: boolean;
  description?: React.ReactNode;
  labelPlacement?: 'inside' | 'outside' | 'outside-left';
};

const pad = (value: number) => String(value).padStart(2, '0');

const toDateValue = (raw?: string | null): CalendarDate | null => {
  const text = (raw || '').trim();
  if (!text) return null;
  try {
    const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return new CalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
    const local = dayjs(text);
    return local.isValid() ? new CalendarDate(local.year(), local.month() + 1, local.date()) : null;
  } catch {
    return null;
  }
};

const toDateTimeValue = (raw?: string | null): CalendarDateTime | null => {
  const text = (raw || '').trim();
  if (!text) return null;
  try {
    const local = dayjs(text);
    if (!local.isValid()) return null;
    return parseDateTime(`${local.format('YYYY-MM-DD')}T${local.format('HH:mm')}:00`);
  } catch {
    return null;
  }
};

export const AdminDatePicker: React.FC<PickerCommonProps> = ({
  label, 'aria-label': ariaLabel, value, onValueChange, size = 'sm', className = '',
  isDisabled, isReadOnly, isRequired, description, labelPlacement,
}) => {
  const date = toDateValue(value);
  return (
    <DatePicker
      aria-label={ariaLabel || (typeof label === 'string' ? label : '选择日期')}
      label={label}
      value={date as any}
      onChange={(next) => {
        if (!next) { onValueChange(''); return; }
        const value = next as CalendarDate;
        onValueChange(`${value.year}-${pad(value.month)}-${pad(value.day)}`);
      }}
      size={size}
      className={`admin-date-picker ${className}`}
      isDisabled={isDisabled}
      isReadOnly={isReadOnly}
      isRequired={isRequired}
      description={description}
      labelPlacement={labelPlacement}
      showMonthAndYearPickers
      visibleMonths={1}
      popoverProps={{ placement: 'bottom-start' }}
      CalendarBottomContent={date ? <div className="flex justify-end border-t border-divider px-2 py-1.5"><Button size="sm" variant="light" onPress={() => onValueChange('')}>清空</Button></div> : undefined}
      classNames={{ inputWrapper: 'min-h-9', selectorButton: 'text-default-500', calendar: 'admin-date-calendar' }}
    />
  );
};

/** Native HeroUI date + time picker. Value format matches datetime-local (YYYY-MM-DDTHH:mm). */
export const AdminDateTimePicker: React.FC<PickerCommonProps> = ({
  label, 'aria-label': ariaLabel, value, onValueChange, size = 'sm', className = '',
  isDisabled, isReadOnly, isRequired, description, labelPlacement,
}) => {
  const dateTime = toDateTimeValue(value);
  return (
    <DatePicker
      aria-label={ariaLabel || (typeof label === 'string' ? label : '选择日期时间')}
      label={label}
      value={dateTime as any}
      onChange={(next) => {
        if (!next) { onValueChange(''); return; }
        const value = next as CalendarDateTime;
        onValueChange(`${value.year}-${pad(value.month)}-${pad(value.day)}T${pad(value.hour)}:${pad(value.minute)}`);
      }}
      size={size}
      className={`admin-date-picker ${className}`}
      isDisabled={isDisabled}
      isReadOnly={isReadOnly}
      isRequired={isRequired}
      description={description}
      labelPlacement={labelPlacement}
      granularity="minute"
      hourCycle={24}
      showMonthAndYearPickers
      visibleMonths={1}
      popoverProps={{ placement: 'bottom-start' }}
      CalendarBottomContent={dateTime ? <div className="flex justify-end border-t border-divider px-2 py-1.5"><Button size="sm" variant="light" onPress={() => onValueChange('')}>清空</Button></div> : undefined}
      classNames={{ inputWrapper: 'min-h-9', selectorButton: 'text-default-500', calendar: 'admin-date-calendar' }}
    />
  );
};
