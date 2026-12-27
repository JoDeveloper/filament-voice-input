<?php

declare(strict_types=1);

namespace Demo\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;

final class User extends Authenticatable
{
    protected $guarded = [];

    public function getAuthPassword(): string
    {
        return '';
    }
}
