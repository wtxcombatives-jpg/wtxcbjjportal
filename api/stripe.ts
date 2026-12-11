import configHandler from './_stripe/config.js';
import productsHandler from './_stripe/products.js';
import checkoutHandler from './_stripe/checkout.js';
import customersHandler from './_stripe/customers.js';
import importCustomersHandler from './_stripe/importCustomers.js';
import paymentScheduleHandler from './_stripe/paymentSchedule.js';
import verifyMembershipsHandler from './_stripe/verifyMemberships.js';
import familyRecountHandler from './_stripe/familyRecount.js';
import customSaleHandler from './_stripe/customSale.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  const parsedBody =
    typeof req.body === 'string'
      ? (() => {
          try {
            return JSON.parse(req.body || '{}');
          } catch {
            return {};
          }
        })()
      : req.body || {};

  const action = String(req.query?.action || parsedBody?.action || '')
    .trim()
    .toLowerCase();

  switch (action) {
    case 'config':
      return configHandler(req, res);

    case 'status': {
      req.query = { ...(req.query || {}), status: '1' };
      return productsHandler(req, res);
    }

    case 'products':
    case 'create-price':
    case 'sync-products':
    case 'create-membership':
    case 'create-gear':
      return productsHandler(req, res);

    case 'checkout':
    case 'verify-checkout':
    case 'verify-session':
      return checkoutHandler(req, res);

    case 'customers':
    case 'sync-customer':
      return customersHandler(req, res);

    case 'import-customers':
    case 'importcustomers':
      return importCustomersHandler(req, res);

    case 'payment-schedule':
    case 'paymentschedule':
      return paymentScheduleHandler(req, res);

    case 'verify-memberships':
    case 'verifymemberships':
    case 'verify-stripe':
      return verifyMembershipsHandler(req, res);

    case 'family-recount':
    case 'update-subscription':
      return familyRecountHandler(req, res);

    case 'custom-sale':
    case 'custom-sale-checkout':
    case 'verify-custom-sale':
      return customSaleHandler(req, res);

    default:
      return res.status(400).json({
        error: action
          ? `Unknown Stripe action: ${action}`
          : 'Missing required Stripe action parameter',
      });
  }
}
