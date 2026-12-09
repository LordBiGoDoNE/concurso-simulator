package br.com.concursosimulator.examdiagnosis.domain;

import br.com.concursosimulator.questionbank.domain.Topic;

/** Assunto do catálogo próprio das provas, com vínculo canônico opcional (D4). */
public record ExamSubject(String key, String disciplineKey, String name, Topic canonical) {
    public ExamSubject {
        key = TextRules.key(key, "Chave do assunto");
        disciplineKey = TextRules.key(disciplineKey, "Chave da disciplina do assunto");
        name = TextRules.required(name, TextRules.NAME_MAX, "Nome do assunto");
    }
}
