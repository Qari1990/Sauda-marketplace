import React from 'react';
import { CONTACT_EMAIL, LegalPage } from '@/components/legal';

export default function Terms() {
  return (
    <LegalPage title="Terms of use" intro="By using Sauda you agree to these terms."
      sections={[
        ['What Sauda is', [
          'Sauda is a place where buyers and sellers find each other. We do not own, check, deliver or guarantee any item, and we do not handle payments. The sale is between the buyer and the seller.',
        ]],
        ['Your account', [
          'You must be 18 or older, give a correct name and your own mobile number, and use one account. Use your own email address and do not share your password or login codes.',
        ]],
        ['Ads', [
          'Post only items you own or may sell, with honest details, real photos and a real price. Do not put phone numbers in ads or chats.',
          'Not allowed: stolen goods, weapons, drugs, alcohol, medicines, fake or copied products, adult content, wildlife, documents or SIMs, and anything illegal in Pakistan.',
        ]],
        ['Offers and deals', [
          'Offer amounts are public and expire on their own. When an offer or counter is accepted, both sides agree to meet and complete the deal in good faith.',
          'Backing out adds to the public back-out count on your profile.',
        ]],
        ['Safety', [
          'Meet in a public place, check the item before paying, never pay in advance and never share OTP codes. For phones, check PTA status and IMEI.',
        ]],
        ['What is not allowed', [
          'Fraud, harassment, fake offers or ratings, spam, and using another person\'s number for anything except the deal. We may remove ads or block accounts that break these terms.',
        ]],
        ['Responsibility', [
          'Sauda is provided as it is and may sometimes be unavailable. As far as the law allows, we are not responsible for losses from deals between users. The laws of Pakistan apply.',
        ]],
        ['Contact', [`To report a problem, use "Report" on the ad or email ${CONTACT_EMAIL}.`]],
      ]} />
  );
}
