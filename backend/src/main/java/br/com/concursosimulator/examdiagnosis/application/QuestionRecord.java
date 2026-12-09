package br.com.concursosimulator.examdiagnosis.application;

import br.com.concursosimulator.examdiagnosis.domain.*;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/** Questão de prova da conta, com a prova de origem, o assunto e as novas tentativas em ordem. */
public record QuestionRecord(
        UUID examId,
        String examTitle,
        AnswerKeySource answerKeySource,
        ExamDiscipline discipline,
        ExamSubject subject,
        ExamQuestion question,
        List<Retry> retries) {
    public QuestionRecord {
        Objects.requireNonNull(examId);
        Objects.requireNonNull(examTitle);
        Objects.requireNonNull(answerKeySource);
        Objects.requireNonNull(discipline);
        Objects.requireNonNull(subject);
        Objects.requireNonNull(question);
        retries = List.copyOf(retries);
        if (!subject.key().equals(question.subjectKey())
                || !subject.disciplineKey().equals(discipline.key()))
            throw new IllegalArgumentException("Assunto incoerente com a questão");
    }

    public NotebookStatus status() {
        return NotebookStatus.of(question.outcome(), retries);
    }

    /** A mesma questão com mais uma tentativa, recém-registrada. */
    public QuestionRecord withRetry(Retry retry) {
        if (!retry.questionId().equals(question.id())) throw new IllegalArgumentException("Tentativa de outra questão");
        var all = new java.util.ArrayList<>(retries);
        all.add(retry);
        return new QuestionRecord(examId, examTitle, answerKeySource, discipline, subject, question, all);
    }
}
