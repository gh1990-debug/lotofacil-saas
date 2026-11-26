    if (body.action === 'add_external_ticket') {
      if (!userId) throw new Error('Usuário não identificado.');
      const targetContest = Number(body.targetContest);
      const rawTicketsList: number[][] = Array.isArray(body.ticketsList)
        ? body.ticketsList
        : Array.isArray(body.numbers)
        ? [body.numbers]
        : [];

      if (!targetContest || rawTicketsList.length === 0 || rawTicketsList.length > 10) {
        throw new Error('Informe o concurso e entre 1 e 10 bilhetes válidos.');
      }

      const cleanedTickets = rawTicketsList.map((rawNums, idx) => {
        const sorted = Array.from(new Set((rawNums || []).map(Number)))
          .filter((n) => n >= 1 && n <= 25)
          .sort((a, b) => a - b);
        if (sorted.length < 15 || sorted.length > 20) {
          throw new Error(`Bilhete #${idx + 1}: precisa ter entre 15 e 20 dezenas válidas.`);
        }
        return sorted;
      });

      const { data: settings } = await supabase
        .from('system_settings')
        .select('ticket_cost, prize_11, prize_12, prize_13')
        .eq('id', 1)
        .maybeSingle();

      const ticketCost = Number(settings?.ticket_cost ?? 3.5);
      const cycleGoal = Math.max(1, Number(body.cycleTargetContests) || 24);

      let { data: activeCycle } = await supabase
        .from('user_cycles')
        .select('id, total_invested, total_won')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!activeCycle) {
        const { data: newCycle, error: cErr } = await supabase
          .from('user_cycles')
          .insert({
            user_id: userId,
            cycle_number: 1,
            start_contest: targetContest,
            target_contests: cycleGoal,
            contests_played: 1,
            total_invested: 0,
            total_won: 0,
            status: 'active',
          })
          .select('id, total_invested, total_won')
          .single();
        if (cErr) throw new Error(cErr.message);
        activeCycle = newCycle;
      }

      const { data: existingDraw } = await supabase
        .from('draws')
        .select('numbers, prize_14_value, prize_15_value')
        .eq('contest_number', targetContest)
        .maybeSingle();

      let batchCost = 0;
      let batchPrize = 0;
      const rowsToInsert = cleanedTickets.map((sorted) => {
        let isChecked = false;
        let hits: number | null = null;
        let prizeWon = 0;

        if (existingDraw && Array.isArray(existingDraw.numbers)) {
          isChecked = true;
          const drawnSet = new Set(existingDraw.numbers);
          hits = sorted.filter((n) => drawnSet.has(n)).length;
          if (hits === 11) prizeWon = Number(settings?.prize_11 ?? 7);
          else if (hits === 12) prizeWon = Number(settings?.prize_12 ?? 14);
          else if (hits === 13) prizeWon = Number(settings?.prize_13 ?? 35);
          else if (hits === 14) prizeWon = Number(existingDraw.prize_14_value ?? 0);
          else if (hits === 15) prizeWon = Number(existingDraw.prize_15_value ?? 0);
        }

        batchCost += ticketCost;
        batchPrize += prizeWon;

        return {
          user_id: userId,
          cycle_id: activeCycle!.id,
          target_contest: targetContest,
          mode: `${body.mode || 'custom_lab'}_externo`,
          engine_state: 'EXTERNO',
          ticket_size: sorted.length,
          numbers: sorted,
          fixed_numbers: [],
          cost: ticketCost,
          is_checked: isChecked,
          hits,
          prize_won: prizeWon,
        };
      });

      const { error: insErr } = await supabase.from('generated_tickets').insert(rowsToInsert);
      if (insErr) throw new Error(insErr.message);

      await supabase
        .from('user_cycles')
        .update({
          total_invested: Number(activeCycle.total_invested) + batchCost,
          total_won: Number(activeCycle.total_won) + batchPrize,
        })
        .eq('id', activeCycle.id);
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Erro ao atualizar dados.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
