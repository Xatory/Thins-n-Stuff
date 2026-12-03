// Сервер ответил с ошибкой (4xx/5xx): status и текст из тела { error }
export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Запрос не дошёл до сервера или ответ не получен
export class NetworkError extends Error {
  constructor() {
    super('Нет связи с сервером');
  }
}
