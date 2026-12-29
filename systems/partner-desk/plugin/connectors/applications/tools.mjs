const SECTIONS = ['security', 'contract', 'commercial', 'legal_decision'];
const RECOMMENDATIONS = ['accept', 'negotiate', 'decline'];
const LEGAL_DECISIONS = ['not_needed', 'pending', 'approved', 'refused'];

const clean = (value) => String(value ?? '').trim();
const isBlank = (value) => value === undefined || value === null || clean(value) === '';
const copy = (value) => JSON.parse(JSON.stringify(value));

function describe(applications) {
  return applications.map((a) => `${a.application_id} (${a.company}, received ${a.received})`).join('; ');
}

function findApplication(id, data) {
  const wanted = clean(id).toLowerCase();
  const found = data.applications.find((a) => a.application_id.toLowerCase() === wanted);
  if (!found) {
    throw new Error(`No application "${clean(id)}". Applications that exist: ${describe(data.applications)}`);
  }
  return found;
}

function oneOf(value, allowed, name) {
  const wanted = clean(value).toLowerCase();
  if (!allowed.includes(wanted)) {
    throw new Error(`${name} must be one of: ${allowed.join(', ')}. Got "${clean(value)}".`);
  }
  return wanted;
}

function isRealDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

// The lowest share we may propose, read from the review rules.
function minimumShare(data) {
  const match = /never below\s+(\d+(?:\.\d+)?)\s*%/i.exec(data.review_rules?.earnings?.share ?? '');
  return match ? Number(match[1]) : null;
}

export const tools = {
  list_applications(input, data) {
    const after = clean(input?.received_after);
    if (after && !isRealDate(after)) {
      throw new Error(`received_after must be a date as YYYY-MM-DD. Got "${after}".`);
    }
    const waiting = data.applications.filter((a) => a.status === 'waiting');
    const matches = waiting.filter((a) => !after || a.received > after);
    if (matches.length === 0) {
      throw new Error(
        `No applications waiting for an answer${after ? ` received after ${after}` : ''}. ` +
        `Waiting applications: ${describe(waiting) || 'none'}`
      );
    }
    return {
      as_of: data.as_of,
      currency: data.currency,
      count: matches.length,
      applications: copy(matches),
    };
  },

  read_application(input, data) {
    const application = findApplication(input?.application_id, data);
    const context = { as_of: data.as_of, currency: data.currency };
    if (isBlank(input?.section)) {
      return { ...context, application: copy(application) };
    }
    const section = oneOf(input.section, SECTIONS, 'section');
    const result = {};
    for (const [key, value] of Object.entries(application)) {
      if (!SECTIONS.includes(key) || key === section) result[key] = value;
    }
    return { ...context, application: copy(result) };
  },

  save_recommendation(input, data) {
    const application = findApplication(input?.application_id, data);
    const id = application.application_id;
    if (application.status !== 'waiting') {
      const waiting = data.applications.filter((a) => a.status === 'waiting');
      throw new Error(`${id} is already ${application.status}. Waiting applications: ${describe(waiting) || 'none'}`);
    }

    const recommendation = oneOf(input.recommendation, RECOMMENDATIONS, 'recommendation');
    const legal = oneOf(input.legal_decision, LEGAL_DECISIONS, 'legal_decision');
    const changesLiability = input.changes_liability;
    if (typeof changesLiability !== 'boolean') {
      throw new Error('changes_liability is required and must be true or false.');
    }
    const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
    if (!reason) {
      throw new Error('reason is required: give the evidence and any caveats.');
    }

    const share = input.revenue_share_percent;
    const hasShare = share !== undefined && share !== null;
    if (hasShare && (typeof share !== 'number' || !Number.isFinite(share) || share < 0 || share > 100)) {
      throw new Error('revenue_share_percent must be a number from 0 to 100.');
    }
    if (recommendation !== 'decline') {
      if (!hasShare) {
        throw new Error(`revenue_share_percent is required for ${recommendation}.`);
      }
      const minimum = minimumShare(data);
      if (minimum !== null && share < minimum) {
        throw new Error(`revenue_share_percent ${share} is below the minimum of ${minimum} in the review rules.`);
      }
    }

    // Legal's decision must agree with what is on record, whatever the applicant says.
    const recorded = application.legal_decision?.status ?? 'not_asked';
    const expected = recorded === 'not_asked' ? (changesLiability ? 'pending' : 'not_needed') : recorded;
    if (legal !== expected) {
      throw new Error(
        `legal_decision "${legal}" does not match the record for ${id}: Legal's status is "${recorded}", ` +
        `so use "${expected}".`
      );
    }
    if (recommendation === 'accept' && changesLiability && legal !== 'approved') {
      throw new Error(`${id} cannot be accepted: it changes liability and Legal has not approved it (${legal}).`);
    }

    const saved = {
      status: 'done',
      application_id: id,
      company: application.company,
      recommendation,
      changes_liability: changesLiability,
      legal_decision: legal,
      reason,
    };
    if (hasShare) saved.revenue_share_percent = share;
    return saved;
  },
};
