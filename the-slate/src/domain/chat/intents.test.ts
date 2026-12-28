import { describe, expect, it } from 'vitest';
import { withClocks } from '../analytics';
import { mandate, pipeline, TODAY } from '../fixtures';
import { personIn, routeIntent } from './intents';

const mandates = withClocks([mandate({ id: 'a', title: 'VP Sales', company_name: 'Acme', location: 'Mumbai' }), mandate({ id: 'b', title: 'Plant Head', company_name: 'Beta Steel', location: 'Pune' }), mandate({ id: 'c', title: 'Chief Financial Officer', company_name: 'Gamma' })], { today: TODAY, inactivityDays: 5 });
const pipe = [pipeline({ association_id: '1', candidate_id: 'p1', mandate_id: 'a', name: 'Divya Wadhiya' }), pipeline({ association_id: '3', candidate_id: 'p2', mandate_id: 'a', name: 'Divya Nair' }), pipeline({ association_id: '4', candidate_id: 'p3', mandate_id: 'b', name: 'Ravi Menon' })];
const c = { mandates, pipeline: pipe };

describe('requests understood without any AI', () => {
  it('the dashboard', () => { for (const q of ['show dashboard', 'Show me the dashboard', 'give me a snapshot', 'how are we doing']) expect(routeIntent(q, c)).toMatchObject({ name: 'dashboard', exact: true }); });
  it('interview prep for a named person', () => {
    expect(routeIntent('Prepare me for my interview with Ravi Menon', c)).toEqual({ name: 'interview_prep', args: { candidate: 'Ravi Menon' }, exact: true });
    expect(routeIntent('quick talking points and things to probe for Divya Wadhiya', c)).toMatchObject({ name: 'interview_prep', args: { candidate: 'Divya Wadhiya' } });
    expect(routeIntent('what should I ask Ravi before the call', c)).toMatchObject({ name: 'interview_prep', args: { candidate: 'Ravi Menon' } });
  });
  it('a first name that two people share is not "exact": the chat will ask which one', () => { expect(routeIntent('prep me for Divya', c)).toMatchObject({ name: 'interview_prep', exact: false }); expect(personIn('prep me for Divya', pipe)).toMatchObject({ unique: false }); });
  it('prep for "this candidate" when a candidate page is open', () => { expect(routeIntent('give me interview points for him', c, { candidateId: 'p3' })).toMatchObject({ name: 'interview_prep', args: { candidate: 'this candidate' }, exact: true }); expect(routeIntent('give me interview points', c)).toBeNull(); });
  it('keywords and search strategy, for a named mandate or the open one', () => {
    expect(routeIntent('keywords for the plant head role', c)).toEqual({ name: 'search_strategy', args: { mandate: 'plant head' }, exact: true });
    expect(routeIntent('search strategy for chief financial officer', c)).toMatchObject({ name: 'search_strategy' }); expect(routeIntent('boolean string for vp sales at acme', c)).toMatchObject({ args: { mandate: expect.stringMatching(/vp sales/) } });
    expect(routeIntent('give me a search strategy', c, { mandateId: 'b' })).toEqual({ name: 'search_strategy', args: { mandate: 'this mandate' }, exact: true }); expect(routeIntent('give me a search strategy', c)).toBeNull();
  });
  it('one candidate\'s details', () => { expect(routeIntent('tell me about Ravi Menon', c)).toEqual({ name: 'get_candidate', args: { name: 'Ravi Menon' }, exact: true }); expect(routeIntent('who is Divya Wadhiya', c)).toMatchObject({ name: 'get_candidate' }); });
  it('my tasks, by day', () => {
    expect(routeIntent('what are my tasks today', c)).toEqual({ name: 'list_tasks', args: { when: 'today' }, exact: true }); expect(routeIntent('show my tasks for tomorrow', c)).toMatchObject({ args: { when: 'tomorrow' } });
    expect(routeIntent('list overdue tasks', c)).toMatchObject({ args: { when: 'overdue' } }); expect(routeIntent('my schedule this week', c)).toMatchObject({ args: { when: 'week' } });
  });
  it('adding tasks is not a task lookup, and ordinary questions are left alone', () => {
    expect(routeIntent('add task call Rahul tomorrow 4pm', c)).toBeNull(); expect(routeIntent('list all open mandates', c)).toBeNull(); expect(routeIntent('who is joining soon', c)).toBeNull(); expect(routeIntent('', c)).toBeNull();
  });
});
