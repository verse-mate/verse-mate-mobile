import { announce } from '@/utils/announce';

const dialog = () => {
  const element = document.createElement('div');
  element.setAttribute('aria-modal', 'true');
  return document.body.appendChild(element);
};
const heardIn = () => document.querySelector('[aria-live="polite"]')?.parentElement;
const said = () => document.querySelector('[aria-live="polite"]')?.textContent;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('is said inside the dialog on top, and on the page once the dialogs are gone', () => {
  announce('Comment sent');
  jest.runAllTimers();
  expect(said()).toBe('Comment sent');
  expect(heardIn()).toBe(document.body);

  const sheet = dialog();
  const question = dialog();
  announce('12 of 500');
  jest.runAllTimers();
  expect(said()).toBe('12 of 500');
  expect(heardIn()).toBe(question);

  question.remove();
  announce('Not sent');
  jest.runAllTimers();
  expect(said()).toBe('Not sent');
  expect(heardIn()).toBe(sheet);

  sheet.remove();
  announce('Bruno is unblocked');
  jest.runAllTimers();
  expect(said()).toBe('Bruno is unblocked');
  expect(heardIn()).toBe(document.body);
});

it('is said on the page when the dialog closes just after', () => {
  const sheet = dialog();
  announce('Sent');
  sheet.remove();
  jest.runAllTimers();

  expect(said()).toBe('Sent');
  expect(heardIn()).toBe(document.body);
});
