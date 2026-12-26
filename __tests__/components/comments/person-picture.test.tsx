import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { PersonPicture } from '@/components/comments/person-picture';
import { ThemeProvider } from '@/contexts/ThemeContext';
import type { Person } from '@/lib/comments/person';

const bruno: Person = {
  id: 'bruno',
  firstName: 'Bruno',
  fullName: 'Bruno Lima',
  picture: 'https://pictures.example.com/bruno.png',
  hidden: false,
  you: false,
};
const show = (person: Person) => (
  <ThemeProvider>
    <PersonPicture person={person} size={40} />
  </ThemeProvider>
);

it('shows the initials of a person whose picture does not load, until they have another', async () => {
  const { rerender } = render(show(bruno));
  expect(screen.queryByText('BL')).toBeNull();
  await act(async () => {
    fireEvent(screen.getByTestId('avatar-image'), 'error');
  });
  expect(screen.getByText('BL')).toBeTruthy();

  rerender(show({ ...bruno, picture: 'https://pictures.example.com/new.png' }));
  expect(screen.getByTestId('avatar-image').props.source).toEqual({
    uri: 'https://pictures.example.com/new.png',
  });
});
