import React from 'react';
import { CONTACT_EMAIL, LegalPage } from '@/components/legal';

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" intro="This explains what Sauda collects, who can see it and how to remove it."
      sections={[
        ['What we collect', [
          'Email address and password, to log you in. The password is stored only in scrambled (hashed) form. We do not check yet that the email is really yours.',
          'Name, city and mobile number that you type in. We do not check the number by SMS yet.',
          'Your ads (text, price, area, photos), offers, deals, ratings, chat messages, saved ads and reports.',
          'Our hosting providers keep technical logs, such as IP address and time of request, to run and protect the service.',
        ]],
        ['What other people can see', [
          'Public: your name, city, ratings, completed deals, back-outs and ads. The amount and status of every offer are public, and the buyer appears as "Buyer 1, 2...".',
          'The person you deal with: the seller of an ad sees your name with your offer. Your mobile number is opened only to the other person in an agreed deal, and each opening is logged for both of you.',
          'Chats are visible to the two people in the chat. We may read reported content to handle abuse.',
          'Your email address is never shown to other users.',
        ]],
        ['How we use it', [
          'To run the marketplace, keep it safe and answer you. We do not sell your data and we show no third-party ads.',
        ]],
        ['Where it is stored', [
          'Data is stored with Supabase (database, login and photos) and the website is hosted by Render. To stop fake accounts we keep a scrambled form of the network address for up to 2 days or until the next sign-up after that. These companies may keep data outside Pakistan.',
          'Your login is kept on your device so you stay signed in.',
        ]],
        ['Deleting your account', [
          'Open Account > Delete my account. Your email, number, photos, chats, saved ads and ads without a deal are removed right away. Complete or cancel any deal in progress first.',
          'Past deals stay in the other person\'s history as "Deleted user", with the price, dates and star rating only. Backups may hold copies for a limited time.',
          `If you cannot log in, email ${CONTACT_EMAIL} from the address you signed up with.`,
        ]],
        ['Children', ['Sauda is for people aged 18 and over.']],
        ['Contact', [`Questions or requests: ${CONTACT_EMAIL}. If this policy changes, the date at the top changes too.`]],
      ]} />
  );
}
