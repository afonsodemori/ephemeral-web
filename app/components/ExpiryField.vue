<script setup lang="ts">
  import {
    type CalendarDateTime,
    type DateValue,
    getLocalTimeZone,
    now as zonedNow,
    Time,
    toCalendarDate,
    toCalendarDateTime,
    toZoned,
    today,
    type ZonedDateTime,
  } from '@internationalized/date';
  import type { SelectItem } from '@nuxt/ui';
  import { CUSTOM_DEFAULT_MS, EXPIRY_PRESETS, expiryPolicy, type ExpiryChoice } from '#shared/utils/expiry';

  // Expiry select for the create forms, with a date and time picker for "Custom".
  // Which options show depends on the role; the server re-checks every choice.

  const props = defineProps<{ isAdmin: boolean }>();
  const expiry = defineModel<ExpiryChoice>('expiry', { required: true });
  const expiresAt = defineModel<string | undefined>('expiresAt');

  const NEVER_NOT_ALLOWED = "You're not allowed to create permanent content.";

  const policy = computed(() => expiryPolicy(props.isAdmin));

  const items = computed<SelectItem[]>(() => [
    ...EXPIRY_PRESETS.flatMap((preset): SelectItem[] => {
      if (preset.ms === null) {
        return policy.value.allowNever
          ? [{ label: preset.label, value: preset.id }]
          : [{ label: preset.label, value: preset.id, disabled: true, description: NEVER_NOT_ALLOWED }];
      }
      return policy.value.presets.has(preset.id) ? [{ label: preset.label, value: preset.id }] : [];
    }),
    { label: 'Custom…', value: 'custom' },
  ]);

  // Custom picker state, in the browser's time zone. Set only on the client, when
  // "Custom" is picked, so server and client render the same HTML.
  const timeZone = shallowRef('UTC');
  const date = shallowRef<DateValue>();
  const time = shallowRef<Time | CalendarDateTime | ZonedDateTime>();
  const minDate = shallowRef<DateValue>();
  const maxDate = shallowRef<DateValue>();
  const pickerOpen = ref(false);

  /** Starts the picker at now + 24 h, and bounds the calendar to the role's range. */
  function startCustom() {
    timeZone.value = getLocalTimeZone();
    const current = zonedNow(timeZone.value);
    const start = current.add({ milliseconds: CUSTOM_DEFAULT_MS });
    date.value = toCalendarDate(start);
    time.value = new Time(start.hour, start.minute);
    minDate.value = today(timeZone.value);
    maxDate.value = toCalendarDate(current.add({ milliseconds: policy.value.customMaxMs }));
  }

  const chosen = computed(() =>
    date.value && time.value ? toZoned(toCalendarDateTime(date.value, time.value), timeZone.value).toDate() : null,
  );

  const chosenLabel = computed(() =>
    chosen.value ? chosen.value.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Pick a date',
  );

  watch(expiry, (value) => {
    if (value === 'custom') {
      startCustom();
      pickerOpen.value = true;
    } else {
      expiresAt.value = undefined;
    }
  });

  watch(chosen, (value) => {
    if (expiry.value === 'custom') expiresAt.value = value?.toISOString();
  });
</script>

<template>
  <div class="flex flex-col gap-3 sm:flex-row sm:items-start">
    <UFormField name="expiry" label="Expires in">
      <USelect v-model="expiry" :items="items" class="w-full sm:w-44" />
    </UFormField>

    <UFormField v-if="expiry === 'custom'" name="expiresAt" label="Expires on">
      <UPopover v-model:open="pickerOpen">
        <UButton color="neutral" variant="outline" icon="i-lucide-calendar" :label="chosenLabel" />
        <template #content>
          <div class="space-y-3 p-3">
            <UCalendar v-model="date" :min-value="minDate" :max-value="maxDate" />
            <UFormField label="Time">
              <UInputTime v-model="time" granularity="minute" class="w-full" />
            </UFormField>
          </div>
        </template>
      </UPopover>
    </UFormField>

    <p v-else-if="expiry === 'never'" class="text-sm text-muted sm:pt-7">Never expires.</p>
  </div>
</template>
