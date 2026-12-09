package br.com.concursosimulator.examdiagnosis.domain;

import br.com.concursosimulator.questionbank.domain.TargetRole;
import java.time.LocalDate;
import java.util.Objects;
import java.util.Optional;

/** Metadados declarados da prova realizada. */
public record ExamMetadata(
        String key,
        String title,
        String contest,
        String board,
        int year,
        String role,
        LocalDate appliedOn,
        TargetRole canonicalRole,
        AnswerKeySource answerKeySource,
        String answerKeyNote) {
    public static final int NOTE_MAX = 2_000;

    public ExamMetadata {
        key = TextRules.key(key, "Chave da prova");
        title = TextRules.required(title, TextRules.NAME_MAX, "Título");
        contest = TextRules.required(contest, TextRules.NAME_MAX, "Concurso");
        board = TextRules.required(board, TextRules.NAME_MAX, "Banca");
        role = TextRules.required(role, TextRules.NAME_MAX, "Cargo");
        if (year < 1900 || year > 2100) throw new IllegalArgumentException("Ano inválido");
        Objects.requireNonNull(answerKeySource);
        answerKeyNote = TextRules.optional(answerKeyNote, NOTE_MAX, "Nota do gabarito");
    }

    public Optional<TargetRole> canonicalRoleOptional() {
        return Optional.ofNullable(canonicalRole);
    }
}
