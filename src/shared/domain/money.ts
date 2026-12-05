/**
 * Domínio de Moeda e Valores Monetários (BRL)
 * Regra: Valores monetários SEMPRE representados como inteiros em centavos.
 * Nunca utilizar float/double para cálculos monetários.
 */

export class Money {
  private readonly _cents: number;

  constructor(cents: number) {
    if (!Number.isInteger(cents)) {
      throw new Error(`O valor monetário deve ser um inteiro em centavos. Recebido: ${cents}`);
    }
    this._cents = Math.trunc(cents);
  }

  public static fromCents(cents: number): Money {
    return new Money(cents);
  }

  public static fromReais(reais: number): Money {
    return new Money(Math.round(reais * 100));
  }

  public static zero(): Money {
    return new Money(0);
  }

  public get cents(): number {
    return this._cents;
  }

  public get reais(): number {
    return this._cents / 100;
  }

  public add(other: Money): Money {
    return new Money(this._cents + other._cents);
  }

  public subtract(other: Money): Money {
    const result = this._cents - other._cents;
    return new Money(result < 0 ? 0 : result);
  }

  public multiply(factor: number): Money {
    return new Money(Math.round(this._cents * factor));
  }

  /**
   * Aplica um percentual de desconto (0 a 100)
   */
  public applyDiscountPercent(percent: number): { discount: Money; finalPrice: Money } {
    if (percent < 0 || percent > 100) {
      throw new Error('Percentual de desconto deve estar entre 0 e 100');
    }
    const discountCents = Math.round((this._cents * percent) / 100);
    const finalCents = Math.max(0, this._cents - discountCents);
    return {
      discount: new Money(discountCents),
      finalPrice: new Money(finalCents),
    };
  }

  /**
   * Formata para o padrão monetário brasileiro (ex: R$ 149,90)
   */
  public format(): string {
    return (this._cents / 100).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });
  }

  /**
   * Calcula parcelamento sem juros
   */
  public calculateInstallments(maxInstallments = 6, minInstallmentCents = 3000): {
    installments: number;
    installmentValue: Money;
    formatted: string;
  } {
    if (this._cents <= 0) {
      return {
        installments: 1,
        installmentValue: Money.zero(),
        formatted: '1x de R$ 0,00 sem juros',
      };
    }

    let possible = Math.floor(this._cents / minInstallmentCents);
    possible = Math.min(Math.max(1, possible), maxInstallments);

    const installmentCents = Math.round(this._cents / possible);
    const instMoney = new Money(installmentCents);

    return {
      installments: possible,
      installmentValue: instMoney,
      formatted: `${possible}x de ${instMoney.format()} sem juros`,
    };
  }
}

/**
 * Utilitário direto de formatação rápida de centavos para BRL
 */
export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}
