import { getSupportTicketModel } from '../models/SupportTicket';
import { NotFoundException } from '../middlewares/errorHandler';
import { TicketStatus } from '../types';

export const supportService = {
  async getTickets(params: { status?: string; limit?: number; skip?: number }): Promise<any[]> {
    const SupportTicketModel = getSupportTicketModel();
    const query: any = {};

    if (params.status && params.status !== 'all') {
      query.status = params.status;
    }

    const limit = Math.min(params.limit || 50, 200);
    const skip = params.skip || 0;

    const tickets = await SupportTicketModel.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return tickets.map((t) => t.toJSON());
  },

  async updateTicketStatus(
    ticketId: string,
    status: TicketStatus,
    adminNotes?: string
  ): Promise<any> {
    const SupportTicketModel = getSupportTicketModel();

    let ticket = null;
    if (ticketId.match(/^[0-9a-fA-F]{24}$/)) {
      ticket = await SupportTicketModel.findById(ticketId);
    }
    if (!ticket) {
      ticket = await SupportTicketModel.findOne({ ticket_id: ticketId });
    }

    if (!ticket) {
      throw new NotFoundException(`Support ticket not found: ${ticketId}`);
    }

    ticket.status = status;
    if (adminNotes) ticket.admin_notes = adminNotes;
    if (status === 'solved' || status === 'closed') {
      ticket.resolved_at = new Date();
    }

    await ticket.save();
    return ticket.toJSON();
  },
};
