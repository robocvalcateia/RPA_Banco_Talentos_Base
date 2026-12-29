(() => {
  const localClock = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
  });

  function calendarDate(value) {
    const text = String(value ?? '');
    const date = /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(text) ? text.slice(0, 10) : '';
    if (!date) return '';
    const parsed = new Date(date + 'T00:00:00Z');
    return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date ? date : '';
  }

  function localDate(now = new Date()) {
    const parts = Object.fromEntries(localClock.formatToParts(now).map(({ type, value }) => [type, value]));
    return parts.year + '-' + parts.month + '-' + parts.day;
  }

  function previousDay(day) {
    const date = new Date(day + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10);
  }

  function roundMoney(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  }

  function ratePair(record) {
    return {
      hourlyRate: Number(record?.hourlyRate ?? 0),
      saleHourlyRate: Number(record?.saleHourlyRate ?? 0)
    };
  }

  function sameRates(first, second) {
    return first.hourlyRate === second.hourlyRate && first.saleHourlyRate === second.saleHourlyRate;
  }

  function rateSource(allocated) {
    return {
      baseline: allocated.pricing?.baseline ?? ratePair(allocated),
      periods: allocated.pricing?.periods ?? []
    };
  }

  function livePeriods(pricing) {
    return (pricing.periods || []).filter((period) => !period.cancelledAt && !period.replacedAt);
  }

  function periodOn(pricing, day) {
    return livePeriods(pricing).reduce((current, period) => (
      period.startDate <= day && (!period.endDate || period.endDate >= day)
        && (!current || current.startDate < period.startDate)
        ? period : current
    ), null);
  }

  function ratesOn(pricing, day) {
    return ratePair(periodOn(pricing, day) ?? pricing.baseline);
  }

  function endDateFor(startDate, periods, closedOn = '') {
    const next = livePeriods({ periods })
      .filter((period) => period.startDate > startDate)
      .reduce((first, period) => !first || period.startDate < first ? period.startDate : first, '');
    return [next ? previousDay(next) : '', closedOn].filter(Boolean).sort()[0] ?? '';
  }

  function closePeriods(periods) {
    return periods.map((period) => period.replacedAt || period.cancelledAt ? period : {
      ...period, endDate: endDateFor(period.startDate, periods, period.closedOn)
    });
  }

  function initialPricing(allocated, periodStart, at) {
    const baseline = ratePair(allocated);
    const start = calendarDate(allocated.startDate) || calendarDate(allocated.createdAt);
    const periods = start && start < periodStart ? [{
      id: 'initial', startDate: start, endDate: previousDay(periodStart), ...baseline, recordedAt: at, initial: true
    }] : [];
    return { baseline, periods, notices: [] };
  }

  function registerPeriod(allocated, period) {
    const pricing = allocated.pricing ?? initialPricing(allocated, period.startDate, period.recordedAt);
    const currentDay = livePeriods(pricing).find((item) => item.startDate === period.startDate);
    if (currentDay && sameRates(currentDay, period)) return pricing;
    const periods = pricing.periods.map((item) => item === currentDay ? { ...item, replacedAt: period.recordedAt } : item);
    return {
      ...pricing,
      periods: closePeriods([...periods, { ...period, closedOn: currentDay?.closedOn || pricing.inactiveOn || '' }])
    };
  }

  function deactivatePricing(allocated, day, at) {
    const pricing = allocated.pricing ?? initialPricing(allocated, day, at);
    const active = periodOn(pricing, day);
    const periods = pricing.periods.map((period) => {
      if (period.replacedAt || period.cancelledAt) return period;
      if (period.startDate > day) return { ...period, cancelledAt: at };
      return period === active ? { ...period, closedOn: day } : period;
    });
    const start = calendarDate(allocated.startDate) || calendarDate(allocated.createdAt) || day;
    if (!allocated.pricing && start <= day) {
      periods.splice(0, periods.length, {
        id: 'initial', startDate: start, closedOn: day, ...pricing.baseline, recordedAt: at, initial: true
      });
    }
    return { ...pricing, inactiveOn: day, periods: closePeriods(periods) };
  }

  function reactivatePricing(allocated, day, at, periodId) {
    if (!allocated.pricing?.inactiveOn) return allocated.pricing;
    const current = periodOn(allocated.pricing, day);
    const pricing = { ...allocated.pricing, inactiveOn: '' };
    if (current?.closedOn === day) {
      return {
        ...pricing,
        periods: closePeriods(pricing.periods.map((period) => period === current ? { ...period, closedOn: '' } : period))
      };
    }
    return registerPeriod({ ...allocated, pricing }, {
      id: periodId, startDate: day, ...ratePair(allocated), recordedAt: at, reactivation: true
    });
  }

  function fixedRateSource(allocated) {
    return { baseline: rateSource(allocated).baseline, periods: [] };
  }

  function sourceForMonth(allocated, monthYear) {
    const { baseline, periods } = rateSource(allocated);
    return {
      baseline,
      periods: livePeriods({ periods }).filter((period) => (
        period.startDate.slice(0, 7) <= monthYear && (!period.endDate || period.endDate.slice(0, 7) >= monthYear)
      )).map(({ startDate, endDate, hourlyRate, saleHourlyRate }) => ({
        startDate, endDate, hourlyRate, saleHourlyRate
      }))
    };
  }

  function billingAmounts(entries, pricing) {
    if (!pricing.periods.length) {
      const rawHours = entries.reduce((hours, entry) => hours + Number(entry.hours || 0), 0);
      const { saleHourlyRate } = pricing.baseline;
      return {
        hours: roundMoney(rawHours),
        total: Number((rawHours * saleHourlyRate).toFixed(2)),
        saleHourlyRate
      };
    }
    let rawHours = 0;
    let total = 0;
    for (const entry of entries) {
      const hours = Number(entry.hours || 0);
      rawHours += hours;
      total += hours * ratesOn(pricing, entry.date).saleHourlyRate;
    }
    return {
      hours: roundMoney(rawHours),
      total: roundMoney(total),
      saleHourlyRate: rawHours ? roundMoney(total / rawHours) : pricing.baseline.saleHourlyRate
    };
  }

  function financialSnapshot(allocated, monthYear, entries) {
    const pricing = sourceForMonth(allocated, monthYear);
    return { pricing, billing: billingAmounts(entries, pricing) };
  }

  function reportMonthFinance(allocated, closure, period) {
    if (closure) {
      return closure.financialSnapshot
        ?? period?.financialSnapshots?.[allocated.id]
        ?? { pricing: fixedRateSource(allocated) };
    }
    if (period?.status === 'CLOSED') {
      return period.financialSnapshots?.[allocated.id] ?? { pricing: fixedRateSource(allocated) };
    }
    return { pricing: rateSource(allocated) };
  }

  globalThis.AlcateiaAllocationRates = Object.freeze({
    calendarDate, localDate, ratePair, sameRates, rateSource, periodOn, ratesOn, endDateFor, registerPeriod,
    deactivatePricing, reactivatePricing, fixedRateSource, financialSnapshot, reportMonthFinance,
    billingAmounts, roundMoney
  });
})();
